from bisect import bisect_left
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal
import time

from django.db import transaction
from django.db.models import Max, Q
from django.utils import timezone

from accounts.emails import run_email_task
from exchanges.emails import send_proposal_cancelled_email, send_proposal_created_email
from exchanges.models import (
    AuditLog,
    ExchangeRequest,
    MatchProposal,
    ProposalParticipant,
    TransferRecord,
    _generate_code,
)
from exchanges.services.eligibility import EligibilityService
from hostels.models import Block, Hostel, Room, RoomAllocation
from notifications.models import Notification
from policies.models import PolicyConfig, StudentStanding

PROPOSAL_TYPE_BY_LENGTH = {
    2: MatchProposal.ProposalType.DIRECT,
    3: MatchProposal.ProposalType.CYCLE_3,
    4: MatchProposal.ProposalType.CYCLE_4,
    5: MatchProposal.ProposalType.CYCLE_5,
}

# Safety ceiling per wildcard bucket lookup so 2,000+ dense cliques run well under 5s.
MAX_BUCKET_SCAN = 160


def _bucket_window(bucket, node_idx, limit=MAX_BUCKET_SCAN):
    """Return all items when bucket is small, else a symmetric circular window around node_idx."""
    m = len(bucket)
    if m <= limit:
        return bucket
    pos = bisect_left(bucket, node_idx)
    half = limit // 2
    start = pos - half
    return [bucket[k % m] for k in range(start, start + limit)]


def canonical_cycle_signature(req_ids):
    """Return an orientation-preserving canonical string key for a directed cycle."""
    if not req_ids:
        return ""
    min_idx = min(range(len(req_ids)), key=lambda idx: req_ids[idx])
    rotated = list(req_ids[min_idx:]) + list(req_ids[:min_idx])
    return f"L{len(rotated)}:" + "->".join(str(x) for x in rotated)


def expire_stale_exchanges(policy=None):
    """Expire overdue open requests and unaccepted proposals inside a safe transaction."""
    policy = policy or PolicyConfig.get_active()
    now = timezone.now()
    expired_requests = 0
    expired_proposals = 0

    if policy.auto_expire_stale_requests:
        expired_requests = ExchangeRequest.objects.filter(
            status=ExchangeRequest.RequestStatus.OPEN,
            expires_at__lte=now,
        ).update(status=ExchangeRequest.RequestStatus.EXPIRED, updated_at=now)

    overdue_ids = list(
        MatchProposal.objects.filter(
            status=MatchProposal.ProposalStatus.PENDING_ACCEPTANCE,
            expires_at__lte=now,
        ).values_list("id", flat=True)
    )
    if overdue_ids:
        with transaction.atomic():
            overdue_proposals = list(
                MatchProposal.objects.select_for_update()
                .filter(
                    pk__in=overdue_ids,
                    status=MatchProposal.ProposalStatus.PENDING_ACCEPTANCE,
                    expires_at__lte=now,
                )
                .order_by("id")
            )
            locked_ids = [p.id for p in overdue_proposals]
            if locked_ids:
                expired_proposals = MatchProposal.objects.filter(pk__in=locked_ids).update(
                    status=MatchProposal.ProposalStatus.EXPIRED,
                    updated_at=now,
                )
                ProposalParticipant.objects.filter(
                    proposal_id__in=locked_ids,
                    response_status=ProposalParticipant.ResponseStatus.PENDING,
                ).update(
                    response_status=ProposalParticipant.ResponseStatus.EXPIRED,
                    responded_at=now,
                )
                part_rows = list(
                    ProposalParticipant.objects.select_related("student", "proposal").filter(
                        proposal_id__in=locked_ids
                    )
                )
                part_req_ids = [p.exchange_request_id for p in part_rows]
                if part_req_ids:
                    ExchangeRequest.objects.filter(
                        pk__in=part_req_ids,
                        status=ExchangeRequest.RequestStatus.MATCHED,
                    ).filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now)).update(
                        status=ExchangeRequest.RequestStatus.OPEN,
                        updated_at=now,
                    )
                    ExchangeRequest.objects.filter(
                        pk__in=part_req_ids,
                        status=ExchangeRequest.RequestStatus.MATCHED,
                        expires_at__lte=now,
                    ).update(
                        status=ExchangeRequest.RequestStatus.EXPIRED,
                        updated_at=now,
                    )
                Notification.objects.bulk_create(
                    [
                        Notification(
                            recipient=p.student,
                            category=Notification.Category.EXCHANGE_MATCH,
                            title=f"Proposal Expired ({p.proposal.proposal_code})",
                            message=(
                                f"Proposal {p.proposal.proposal_code} expired before all participants "
                                f"accepted. Valid open requests have returned to the pool."
                            ),
                        )
                        for p in part_rows
                    ],
                    batch_size=500,
                )
                AuditLog.objects.bulk_create(
                    [
                        AuditLog(
                            action="PROPOSAL_EXPIRED",
                            entity_type="MatchProposal",
                            entity_id=p.proposal_code,
                            summary=f"Proposal {p.proposal_code} expired past validity window.",
                            details={"proposal_id": p.id},
                        )
                        for p in overdue_proposals
                    ],
                    batch_size=500,
                )
                if len(part_rows) <= 50:
                    transaction.on_commit(
                        lambda rows=part_rows: run_email_task(
                            lambda: [
                                send_proposal_cancelled_email(
                                    p.student,
                                    p.proposal,
                                    "The proposal acceptance deadline passed before all participants accepted.",
                                )
                                for p in rows
                            ]
                        )
                    )

    return {"expired_requests": expired_requests, "expired_proposals": expired_proposals}


class MatchingEngine:
    """Graph-based 2/3/4/5-party hostel exchange cycle detector with O(N) eligibility pre-checks."""

    @classmethod
    def _compatible_gender_policies(cls, policy, src_gender):
        if not policy.enforce_gender_policy:
            return ("BOYS", "GIRLS", "COED")
        if src_gender == "BOYS":
            return ("BOYS", "COED")
        if src_gender == "GIRLS":
            return ("GIRLS", "COED")
        return ("BOYS", "GIRLS", "COED")

    @classmethod
    def _is_request_valid_in_memory(
        cls,
        *,
        req,
        policy,
        now,
        active_alloc_map,
        standings_map,
        last_transfer_map,
        locked_student_ids,
    ):
        student = req.student
        if not student.is_active or student.role != "STUDENT":
            return False, "Account inactive or not a student."
        if student.id in locked_student_ids:
            return False, "Student already participates in an active proposal."

        active_room_id = active_alloc_map.get(student.id)
        if active_room_id != req.current_room_id:
            return False, "Active room allocation no longer matches request room."

        src_room = req.current_room
        src_hostel = src_room.block.hostel
        if not src_room.is_active or not src_hostel.is_active:
            return False, "Current room or hostel is inactive."

        standing = standings_map.get(student.id)
        if policy.require_fee_clearance and standing is not None:
            if not standing.fee_cleared or standing.outstanding_fee_amount > Decimal("0.00"):
                return False, "Pending fee dues."
        if policy.require_no_disciplinary_hold and standing is not None and standing.has_disciplinary_hold:
            return False, "Disciplinary hold active."
        if standing is not None and standing.manual_block:
            return False, "Manual administrative hold."

        last_tr = last_transfer_map.get(student.id)
        if standing is not None and standing.last_transfer_at is not None:
            if last_tr is None or standing.last_transfer_at > last_tr:
                last_tr = standing.last_transfer_at
        if policy.cooling_off_days > 0 and last_tr is not None:
            if now < last_tr + timedelta(days=policy.cooling_off_days):
                return False, "Cooling-off period active."

        target_hostel = None
        target_type = req.preferred_room_type or ""
        if req.desired_room_id:
            dst_room = req.desired_room
            dst_hostel = dst_room.block.hostel
            if not dst_room.is_active or not dst_hostel.is_active or dst_room.id == src_room.id:
                return False, "Desired room unavailable."
            target_hostel = dst_hostel
            target_type = dst_room.room_type
        elif req.preferred_block_id:
            if not req.preferred_block.hostel.is_active:
                return False, "Preferred block hostel inactive."
            target_hostel = req.preferred_block.hostel
        elif req.preferred_hostel_id:
            if not req.preferred_hostel.is_active:
                return False, "Preferred hostel inactive."
            target_hostel = req.preferred_hostel

        if target_hostel is not None:
            is_cross = target_hostel.id != src_hostel.id
            if is_cross and (not policy.allow_cross_hostel_exchanges or not req.allow_cross_hostel):
                return False, "Cross-hostel swap not allowed."
            if not EligibilityService.hostels_compatible(policy, src_hostel, target_hostel):
                return False, "Hostel gender policy incompatible."
        elif req.allow_cross_hostel and not policy.allow_cross_hostel_exchanges:
            return False, "Campus policy disabled cross-hostel exchanges."

        if policy.enforce_same_room_type and target_type and target_type != src_room.room_type:
            return False, "Room type parity policy mismatch."

        return True, ""

    @classmethod
    def _build_graph(cls, nodes, policy):
        """Index nodes by room/block/hostel/gender buckets and build adjacency sets cleanly."""
        by_room = defaultdict(list)
        by_block = defaultdict(list)
        by_block_any = defaultdict(list)
        by_hostel = defaultdict(list)
        by_hostel_any = defaultdict(list)
        by_policy = defaultdict(list)
        by_policy_any = defaultdict(list)

        for idx, req in enumerate(nodes):
            room = req.current_room
            hostel = room.block.hostel
            by_room[room.id].append(idx)
            by_block[(room.block_id, room.room_type)].append(idx)
            by_block_any[room.block_id].append(idx)
            by_hostel[(hostel.id, room.room_type)].append(idx)
            by_hostel_any[hostel.id].append(idx)
            by_policy[(hostel.gender_policy, room.room_type)].append(idx)
            by_policy_any[hostel.gender_policy].append(idx)

        n = len(nodes)
        adj = [[] for _ in range(n)]
        adj_set = [set() for _ in range(n)]
        rev_adj = [set() for _ in range(n)]

        for i, req in enumerate(nodes):
            src_room = req.current_room
            src_hostel = src_room.block.hostel
            req_rtype = (
                src_room.room_type
                if policy.enforce_same_room_type
                else (req.preferred_room_type or "")
            )

            if req.desired_room_id:
                raw_candidates = by_room.get(req.desired_room_id, [])
            elif req.preferred_block_id:
                bucket = (
                    by_block.get((req.preferred_block_id, req_rtype), [])
                    if req_rtype
                    else by_block_any.get(req.preferred_block_id, [])
                )
                raw_candidates = _bucket_window(bucket, i)
            elif req.preferred_hostel_id or not req.allow_cross_hostel or not policy.allow_cross_hostel_exchanges:
                target_hid = req.preferred_hostel_id or src_hostel.id
                bucket = (
                    by_hostel.get((target_hid, req_rtype), [])
                    if req_rtype
                    else by_hostel_any.get(target_hid, [])
                )
                raw_candidates = _bucket_window(bucket, i)
            else:
                raw_candidates = []
                for gp in cls._compatible_gender_policies(policy, src_hostel.gender_policy):
                    bucket = (
                        by_policy.get((gp, req_rtype), [])
                        if req_rtype
                        else by_policy_any.get(gp, [])
                    )
                    if bucket:
                        raw_candidates.extend(_bucket_window(bucket, i))

            targets = adj[i]
            tset = adj_set[i]
            for j in raw_candidates:
                if i == j or j in tset:
                    continue
                peer = nodes[j]
                if peer.student_id == req.student_id or peer.current_room_id == src_room.id:
                    continue
                dst_room = peer.current_room
                dst_hostel = dst_room.block.hostel
                if dst_hostel.id != src_hostel.id:
                    if not policy.allow_cross_hostel_exchanges or not req.allow_cross_hostel:
                        continue
                    if not EligibilityService.hostels_compatible(policy, src_hostel, dst_hostel):
                        continue
                if policy.enforce_same_room_type and dst_room.room_type != src_room.room_type:
                    continue
                if req.preferred_room_type and not req.desired_room_id and dst_room.room_type != req.preferred_room_type:
                    continue
                targets.append(j)
                tset.add(j)
                rev_adj[j].add(i)

        return adj, adj_set, rev_adj

    @staticmethod
    def _find_cycle_of_length(start, length, nodes, adj, adj_set, rev_adj, used, blocked_sigs):
        """Find one simple valid cycle of exact `length` (3, 4, or 5) starting at `start`."""
        s0 = nodes[start].student_id

        def _valid_next(idx, path_students):
            return not used[idx] and nodes[idx].student_id not in path_students

        def _sig_ok(cycle_idxs):
            return canonical_cycle_signature([nodes[idx].id for idx in cycle_idxs]) not in blocked_sigs

        if length == 3:
            in_to_start = rev_adj[start]
            for v1 in adj[start]:
                if not _valid_next(v1, {s0}):
                    continue
                s1 = nodes[v1].student_id
                candidates_v2 = adj_set[v1] & in_to_start
                if not candidates_v2:
                    continue
                for v2 in sorted(candidates_v2):
                    if v2 == start or v2 == v1 or used[v2]:
                        continue
                    s2 = nodes[v2].student_id
                    if s2 == s0 or s2 == s1:
                        continue
                    cycle = [start, v1, v2]
                    if _sig_ok(cycle):
                        return cycle
            return None

        if length == 4:
            rev_start = [x for x in sorted(rev_adj[start]) if not used[x] and x != start and nodes[x].student_id != s0]
            if not rev_start:
                return None
            # Map middle node v2 -> candidate closing nodes v3 that connect to start
            mid_to_close = defaultdict(list)
            for v3 in rev_start:
                for v2 in rev_adj[v3]:
                    if not used[v2] and v2 != start and v2 != v3:
                        mid_to_close[v2].append(v3)
            if not mid_to_close:
                return None

            for v1 in adj[start]:
                if not _valid_next(v1, {s0}):
                    continue
                s1 = nodes[v1].student_id
                common_mids = [v2 for v2 in adj[v1] if v2 in mid_to_close and v2 != start and not used[v2]]
                for v2 in common_mids:
                    s2 = nodes[v2].student_id
                    if s2 == s0 or s2 == s1:
                        continue
                    for v3 in mid_to_close[v2]:
                        if v3 == v1 or v3 == v2 or used[v3]:
                            continue
                        s3 = nodes[v3].student_id
                        if s3 in (s0, s1, s2):
                            continue
                        cycle = [start, v1, v2, v3]
                        if _sig_ok(cycle):
                            return cycle
            return None

        if length == 5:
            rev_start = [x for x in sorted(rev_adj[start]) if not used[x] and x != start and nodes[x].student_id != s0]
            if not rev_start:
                return None
            # Meet-in-the-middle backward 2 hops: v3 -> v4 -> start
            v3_to_v4 = defaultdict(list)
            for v4 in rev_start:
                s4 = nodes[v4].student_id
                for v3 in rev_adj[v4]:
                    if not used[v3] and v3 not in (start, v4) and nodes[v3].student_id not in (s0, s4):
                        v3_to_v4[v3].append(v4)
            if not v3_to_v4:
                return None
            v3_keys = set(v3_to_v4.keys())

            steps = 0
            for v1 in adj[start]:
                if not _valid_next(v1, {s0}):
                    continue
                s1 = nodes[v1].student_id
                for v2 in adj[v1]:
                    steps += 1
                    if steps > 1500:
                        return None
                    if used[v2] or v2 in (start, v1):
                        continue
                    s2 = nodes[v2].student_id
                    if s2 in (s0, s1):
                        continue
                    candidates_v3 = adj_set[v2] & v3_keys
                    if not candidates_v3:
                        continue
                    for v3 in sorted(candidates_v3):
                        if v3 in (start, v1, v2) or used[v3]:
                            continue
                        s3 = nodes[v3].student_id
                        if s3 in (s0, s1, s2):
                            continue
                        for v4 in v3_to_v4[v3]:
                            if v4 in (start, v1, v2, v3) or used[v4]:
                                continue
                            s4 = nodes[v4].student_id
                            if s4 in (s0, s1, s2, s3):
                                continue
                            cycle = [start, v1, v2, v3, v4]
                            if _sig_ok(cycle):
                                return cycle
            return None

        return None

    @classmethod
    def _cycle_payload(cls, cycle_nodes):
        length = len(cycle_nodes)
        hostel_codes = {n.current_room.block.hostel.code for n in cycle_nodes}
        steps = []
        for idx, req in enumerate(cycle_nodes):
            target = cycle_nodes[(idx + 1) % length]
            steps.append(
                {
                    "sequence_order": idx,
                    "request_id": req.id,
                    "request_code": req.request_code,
                    "student_id": req.student_id,
                    "student_name": f"{req.student.first_name} {req.student.last_name}".strip()
                    or req.student.email,
                    "student_reg_no": req.student.reg_no or "",
                    "from_room_id": req.current_room_id,
                    "from_room_number": req.current_room.room_number,
                    "from_hostel_code": req.current_room.block.hostel.code,
                    "to_room_id": target.current_room_id,
                    "to_room_number": target.current_room.room_number,
                    "to_hostel_code": target.current_room.block.hostel.code,
                }
            )
        return {
            "proposal_type": PROPOSAL_TYPE_BY_LENGTH[length],
            "cycle_length": length,
            "is_cross_hostel": len(hostel_codes) > 1,
            "cycle_signature": canonical_cycle_signature([n.id for n in cycle_nodes]),
            "steps": steps,
        }

    @classmethod
    def run(
        cls,
        *,
        actor=None,
        dry_run=False,
        hostel_code=None,
        focus_student_id=None,
        focus_request_id=None,
        max_cycles=None,
    ):
        """Discover valid 2/3/4/5-party swap cycles and optionally persist MatchProposals."""
        started = time.perf_counter()
        policy = PolicyConfig.get_active()
        expiry_stats = expire_stale_exchanges(policy=policy)
        now = timezone.now()

        if hostel_code:
            target_code = hostel_code.strip()
            matching_room_ids = list(
                Room.objects.filter(block__hostel__code__iexact=target_code).values_list(
                    "id", flat=True
                )
            )
            queryset = ExchangeRequest.objects.filter(
                status=ExchangeRequest.RequestStatus.OPEN,
                current_room_id__in=matching_room_ids,
            )
        else:
            queryset = ExchangeRequest.objects.filter(
                status=ExchangeRequest.RequestStatus.OPEN
            )

        open_requests = list(
            queryset.filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now)).order_by(
                "created_at", "id"
            )
        )
        if not open_requests:
            return {
                "dry_run": dry_run,
                "open_requests_scanned": 0,
                "eligible_requests": 0,
                "invalidated_requests": 0,
                "expired_requests": expiry_stats["expired_requests"],
                "expired_proposals": expiry_stats["expired_proposals"],
                "cycles_found": 0,
                "proposals_created": 0,
                "proposals": [],
                "elapsed_ms": round((time.perf_counter() - started) * 1000, 2),
            }

        # Populate all foreign keys via flat indexed PK queries to avoid PostgreSQL join-planner stalls.
        from django.contrib.auth import get_user_model

        UserModel = get_user_model()
        student_ids = {r.student_id for r in open_requests}
        students_map = {
            u.id: u
            for u in UserModel.objects.only(
                "id", "email", "first_name", "last_name", "reg_no", "is_active", "role"
            ).filter(pk__in=student_ids)
        }

        room_ids = {r.current_room_id for r in open_requests} | {
            r.desired_room_id for r in open_requests if r.desired_room_id
        }
        rooms_map = Room.objects.in_bulk(room_ids) if room_ids else {}

        block_ids = {rm.block_id for rm in rooms_map.values()} | {
            r.preferred_block_id for r in open_requests if r.preferred_block_id
        }
        blocks_map = Block.objects.in_bulk(block_ids) if block_ids else {}

        hostel_ids = {blk.hostel_id for blk in blocks_map.values()} | {
            r.preferred_hostel_id for r in open_requests if r.preferred_hostel_id
        }
        hostels_map = Hostel.objects.in_bulk(hostel_ids) if hostel_ids else {}

        for blk in blocks_map.values():
            blk.hostel = hostels_map[blk.hostel_id]
        for rm in rooms_map.values():
            rm.block = blocks_map[rm.block_id]
        for req in open_requests:
            req.student = students_map[req.student_id]
            req.current_room = rooms_map[req.current_room_id]
            if req.desired_room_id and req.desired_room_id in rooms_map:
                req.desired_room = rooms_map[req.desired_room_id]
            if req.preferred_block_id and req.preferred_block_id in blocks_map:
                req.preferred_block = blocks_map[req.preferred_block_id]
            if req.preferred_hostel_id and req.preferred_hostel_id in hostels_map:
                req.preferred_hostel = hostels_map[req.preferred_hostel_id]

        standings_map = {
            s.student_id: s for s in StudentStanding.objects.filter(student_id__in=student_ids)
        }
        active_alloc_map = dict(
            RoomAllocation.objects.filter(
                student_id__in=student_ids,
                status=RoomAllocation.AllocationStatus.ACTIVE,
            ).values_list("student_id", "room_id")
        )
        last_transfer_map = {
            row["student_id"]: row["latest"]
            for row in TransferRecord.objects.filter(student_id__in=student_ids)
            .values("student_id")
            .annotate(latest=Max("transferred_at"))
        }
        locked_student_ids = set(
            ProposalParticipant.objects.filter(
                student_id__in=student_ids,
                proposal__status__in=MatchProposal.ACTIVE_STATUSES,
                response_status__in=[
                    ProposalParticipant.ResponseStatus.PENDING,
                    ProposalParticipant.ResponseStatus.ACCEPTED,
                ],
            ).values_list("student_id", flat=True)
        )
        blocked_sigs = set(
            MatchProposal.objects.filter(
                status__in=[
                    *MatchProposal.ACTIVE_STATUSES,
                    MatchProposal.ProposalStatus.REJECTED,
                    MatchProposal.ProposalStatus.CANCELLED,
                    MatchProposal.ProposalStatus.EXPIRED,
                ]
            ).values_list("cycle_signature", flat=True)
        )

        valid_nodes = []
        invalid_updates = []
        for req in open_requests:
            ok, reason = cls._is_request_valid_in_memory(
                req=req,
                policy=policy,
                now=now,
                active_alloc_map=active_alloc_map,
                standings_map=standings_map,
                last_transfer_map=last_transfer_map,
                locked_student_ids=locked_student_ids,
            )
            if ok:
                valid_nodes.append(req)
            else:
                invalid_updates.append((req.id, reason))

        if invalid_updates and not dry_run:
            for req_id, reason in invalid_updates:
                ExchangeRequest.objects.filter(pk=req_id, status=ExchangeRequest.RequestStatus.OPEN).update(
                    is_eligible_snapshot=False,
                    eligibility_notes=[reason],
                    eligibility_checked_at=now,
                    updated_at=now,
                )

        if len(valid_nodes) < 2:
            return {
                "dry_run": dry_run,
                "open_requests_scanned": len(open_requests),
                "eligible_requests": len(valid_nodes),
                "invalidated_requests": len(invalid_updates),
                "expired_requests": expiry_stats["expired_requests"],
                "expired_proposals": expiry_stats["expired_proposals"],
                "cycles_found": 0,
                "proposals_created": 0,
                "proposals": [],
                "elapsed_ms": round((time.perf_counter() - started) * 1000, 2),
            }

        adj, adj_set, rev_adj = cls._build_graph(valid_nodes, policy)
        n = len(valid_nodes)
        used = [False] * n
        min_len = 2 if policy.allow_direct_swaps else 3
        max_len = min(5, max(3, policy.max_chain_length))

        # Order start candidates by lowest combined connectivity first to preserve sparse cycles.
        ordered_starts = sorted(
            (i for i in range(n) if adj[i] and rev_adj[i]),
            key=lambda idx: (len(adj[idx]) + len(rev_adj[idx]), idx),
        )
        if focus_request_id is not None:
            ordered_starts = [i for i in ordered_starts if valid_nodes[i].id == focus_request_id]
        elif focus_student_id is not None:
            ordered_starts = [i for i in ordered_starts if valid_nodes[i].student_id == focus_student_id]

        discovered = []
        for length in range(min_len, max_len + 1):
            if length == 2:
                for u in ordered_starts:
                    if used[u]:
                        continue
                    su = valid_nodes[u].student_id
                    for v in adj[u]:
                        if used[v] or valid_nodes[v].student_id == su:
                            continue
                        if u not in adj_set[v]:
                            continue
                        sig = canonical_cycle_signature([valid_nodes[u].id, valid_nodes[v].id])
                        if sig in blocked_sigs:
                            continue
                        discovered.append([valid_nodes[u], valid_nodes[v]])
                        blocked_sigs.add(sig)
                        if not dry_run or focus_request_id is None:
                            used[u] = True
                            used[v] = True
                        break
                    if max_cycles and len(discovered) >= max_cycles:
                        break
            else:
                for start in ordered_starts:
                    if used[start]:
                        continue
                    cycle_idxs = cls._find_cycle_of_length(
                        start, length, valid_nodes, adj, adj_set, rev_adj, used, blocked_sigs
                    )
                    if cycle_idxs:
                        cycle_nodes = [valid_nodes[idx] for idx in cycle_idxs]
                        sig = canonical_cycle_signature([r.id for r in cycle_nodes])
                        discovered.append(cycle_nodes)
                        blocked_sigs.add(sig)
                        if not dry_run or focus_request_id is None:
                            for idx in cycle_idxs:
                                used[idx] = True
                    if max_cycles and len(discovered) >= max_cycles:
                        break
            if max_cycles and len(discovered) >= max_cycles:
                break

        previews = [cls._cycle_payload(cycle) for cycle in discovered]
        if dry_run or not discovered:
            return {
                "dry_run": dry_run,
                "open_requests_scanned": len(open_requests),
                "eligible_requests": len(valid_nodes),
                "invalidated_requests": len(invalid_updates),
                "expired_requests": expiry_stats["expired_requests"],
                "expired_proposals": expiry_stats["expired_proposals"],
                "cycles_found": len(previews),
                "proposals_created": 0,
                "proposals": previews,
                "elapsed_ms": round((time.perf_counter() - started) * 1000, 2),
            }

        created_proposals = []
        expires_at = now + timedelta(hours=policy.proposal_validity_hours)
        all_req_ids = sorted({req.id for cycle in discovered for req in cycle})
        candidate_sigs = [payload["cycle_signature"] for payload in previews]
        creator = actor if getattr(actor, "is_authenticated", False) else None
        actor_role = getattr(creator, "role", "") if creator is not None else ""

        with transaction.atomic():
            open_locked = set(
                ExchangeRequest.objects.select_for_update()
                .filter(pk__in=all_req_ids, status=ExchangeRequest.RequestStatus.OPEN)
                .order_by("id")
                .values_list("id", flat=True)
            )
            active_sigs_locked = set(
                MatchProposal.objects.filter(
                    cycle_signature__in=candidate_sigs,
                    status__in=MatchProposal.ACTIVE_STATUSES,
                ).values_list("cycle_signature", flat=True)
            )

            eligible_cycles = []
            proposals_to_create = []
            for cycle_nodes, payload in zip(discovered, previews):
                cycle_req_ids = [r.id for r in cycle_nodes]
                if not all(rid in open_locked for rid in cycle_req_ids):
                    continue
                if payload["cycle_signature"] in active_sigs_locked:
                    continue
                active_sigs_locked.add(payload["cycle_signature"])
                eligible_cycles.append((cycle_nodes, payload))
                proposals_to_create.append(
                    MatchProposal(
                        proposal_code=_generate_code("PRP"),
                        proposal_type=payload["proposal_type"],
                        cycle_length=payload["cycle_length"],
                        is_cross_hostel=payload["is_cross_hostel"],
                        cycle_signature=payload["cycle_signature"],
                        status=MatchProposal.ProposalStatus.PENDING_ACCEPTANCE,
                        expires_at=expires_at,
                        created_by=creator,
                    )
                )

            if proposals_to_create:
                saved_proposals = MatchProposal.objects.bulk_create(proposals_to_create, batch_size=500)
                participants = []
                notifications = []
                audits = []
                matched_req_ids = []

                for proposal, (cycle_nodes, payload) in zip(saved_proposals, eligible_cycles):
                    k = len(cycle_nodes)
                    cycle_req_ids = [r.id for r in cycle_nodes]
                    matched_req_ids.extend(cycle_req_ids)
                    for idx, req in enumerate(cycle_nodes):
                        target = cycle_nodes[(idx + 1) % k]
                        participants.append(
                            ProposalParticipant(
                                proposal=proposal,
                                exchange_request=req,
                                student=req.student,
                                sequence_order=idx,
                                from_room=req.current_room,
                                to_room=target.current_room,
                            )
                        )
                        notifications.append(
                            Notification(
                                recipient=req.student,
                                category=Notification.Category.EXCHANGE_MATCH,
                                title=f"Room Exchange Match Found ({proposal.proposal_code})",
                                message=(
                                    f"A {k}-party match proposal was found moving you from "
                                    f"{req.current_room.block.hostel.code} Room {req.current_room.room_number} "
                                    f"to {target.current_room.block.hostel.code} Room {target.current_room.room_number}. "
                                    f"Review and respond before expiry."
                                ),
                            )
                        )

                    audits.append(
                        AuditLog(
                            actor=creator,
                            actor_role=actor_role,
                            action="PROPOSAL_CREATED",
                            entity_type="MatchProposal",
                            entity_id=proposal.proposal_code,
                            summary=f"Created {proposal.proposal_type} proposal {proposal.proposal_code}.",
                            details={
                                "proposal_id": proposal.id,
                                "cycle_length": k,
                                "is_cross_hostel": proposal.is_cross_hostel,
                                "request_ids": sorted(cycle_req_ids),
                            },
                        )
                    )
                    created_proposals.append(
                        {
                            **payload,
                            "id": proposal.id,
                            "proposal_code": proposal.proposal_code,
                            "status": proposal.status,
                            "expires_at": proposal.expires_at.isoformat(),
                        }
                    )

                ProposalParticipant.objects.bulk_create(participants, batch_size=500)
                ExchangeRequest.objects.filter(pk__in=matched_req_ids).update(
                    status=ExchangeRequest.RequestStatus.MATCHED,
                    updated_at=now,
                )
                Notification.objects.bulk_create(notifications, batch_size=500)
                AuditLog.objects.bulk_create(audits, batch_size=500)
                if len(participants) <= 50:
                    email_items = list(zip([p.student for p in participants], [p.proposal for p in participants], participants))
                    transaction.on_commit(
                        lambda items=email_items: run_email_task(
                            lambda: [
                                send_proposal_created_email(s, pr, part)
                                for s, pr, part in items
                            ]
                        )
                    )

        return {
            "dry_run": False,
            "open_requests_scanned": len(open_requests),
            "eligible_requests": len(valid_nodes),
            "invalidated_requests": len(invalid_updates),
            "expired_requests": expiry_stats["expired_requests"],
            "expired_proposals": expiry_stats["expired_proposals"],
            "cycles_found": len(previews),
            "proposals_created": len(created_proposals),
            "proposals": created_proposals,
            "elapsed_ms": round((time.perf_counter() - started) * 1000, 2),
        }
