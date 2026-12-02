import logging

from django.utils import timezone
from django.utils.html import escape

from accounts.emails import _render_email_shell, _send_branded_email

logger = logging.getLogger(__name__)


def _email_allowed(recipient, pref_key):
    if recipient is None:
        return False
    getter = getattr(recipient, "get_notification_preferences", None)
    if callable(getter):
        return bool(getter().get(pref_key, True))
    return True


def _user_display_name(user):
    if user is None:
        return "System"
    full = f"{user.first_name} {user.last_name}".strip()
    return full or user.email


def _participant_brief(proposal, participants=None):
    rows = list(participants) if participants is not None else list(
        proposal.participants.select_related("student", "exchange_request").order_by("sequence_order")
    )
    req_codes = ", ".join(p.exchange_request.request_code for p in rows) or proposal.proposal_code
    student_names = ", ".join(_user_display_name(p.student) for p in rows)
    return req_codes, student_names


def _room_label(room):
    if room is None:
        return "—"
    return f"{room.block.hostel.code} · {room.block.name} · Room {room.room_number}"


def _format_expiry(dt):
    if dt is None:
        return "—"
    return timezone.localtime(dt).strftime("%d %b %Y, %I:%M %p %Z")


def send_proposal_created_email(student, proposal, participant):
    """Send a branded email notifying a student of a new match proposal."""
    if not _email_allowed(student, "email_match_found"):
        return
    full_name = f"{student.first_name} {student.last_name}".strip() or student.email
    from_label = _room_label(participant.from_room)
    to_label = _room_label(participant.to_room)
    expires_str = _format_expiry(proposal.expires_at)

    body_html = f"""
    <p style="margin:0 0 14px;">
      Great news! The LPU Hostel Room Exchange engine found a matching
      <strong>{escape(proposal.get_proposal_type_display())}</strong> proposal involving your request.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;width:36%;">Proposal Code</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(proposal.proposal_code)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Current Room</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(from_label)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Target Room</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1D4ED8;">{escape(to_label)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Accept Before</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#B45309;">{escape(expires_str)}</td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Sign in to <strong>My Proposals</strong> on the portal to accept or decline. All participants
      must accept before your Warden or Chief Warden can review the transfer.
    </p>
    """
    html_body = _render_email_shell(
        badge="Match Found",
        title="Room Exchange Match Proposal",
        greeting=f"Hello {full_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Portal.",
    )
    plain_text = (
        f"Hello {full_name},\n\n"
        f"Match proposal {proposal.proposal_code} ({proposal.get_proposal_type_display()}) was found.\n"
        f"Move: {from_label} -> {to_label}\n"
        f"Valid until: {expires_str}\n\n"
        "Please sign in to My Proposals on the LPU Hostel Room Exchange Portal to respond.\n"
    )
    try:
        _send_branded_email(
            subject=f"Room Exchange Match Found ({proposal.proposal_code}) – LPU Hostel Portal",
            recipient_email=student.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending match email to %s: %s", student.email, exc)


def send_proposal_cancelled_email(student, proposal, reason):
    """Send a branded email telling a participant a proposal was cancelled or expired."""
    pref_key = (
        "email_expiry_reminders"
        if "expir" in (reason or "").lower()
        else "email_proposal_updates"
    )
    if not _email_allowed(student, pref_key):
        return
    full_name = f"{student.first_name} {student.last_name}".strip() or student.email
    body_html = f"""
    <p style="margin:0 0 14px;">
      Proposal <strong>{escape(proposal.proposal_code)}</strong>
      ({escape(proposal.get_proposal_type_display())}) has been closed:
    </p>
    <div style="margin:14px 0 18px;padding:14px 16px;background-color:#FEF2F2;border-left:4px solid #DC2626;border-radius:8px;font-size:13px;color:#7F1D1D;">
      {escape(reason)}
    </div>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Your room allocation has not changed, and your valid open exchange request remains available
      in the matching pool.
    </p>
    """
    html_body = _render_email_shell(
        badge="Proposal Update",
        title="Match Proposal Closed",
        greeting=f"Hello {full_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Portal.",
    )
    plain_text = (
        f"Hello {full_name},\n\n"
        f"Proposal {proposal.proposal_code} has been closed.\n"
        f"Reason: {reason}\n\n"
        "No room allocations changed, and valid open requests were returned to the matching pool.\n"
    )
    try:
        _send_branded_email(
            subject=f"Proposal Closed ({proposal.proposal_code}) – LPU Hostel Portal",
            recipient_email=student.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending cancel email to %s: %s", student.email, exc)


def send_proposal_ready_for_approval_email(recipient, proposal, is_staff=False):
    """Notify participants or the reviewing Warden / Chief Warden that all parties accepted."""
    if not _email_allowed(recipient, "email_proposal_updates"):
        return
    full_name = f"{recipient.first_name} {recipient.last_name}".strip() or recipient.email
    stage = (
        "Chief Warden Cross-Hostel Approval"
        if proposal.is_cross_hostel
        else "Hostel Warden Approval"
    )
    intro = (
        f"All {proposal.cycle_length} participants in proposal <strong>{escape(proposal.proposal_code)}</strong> have accepted their room moves. The proposal is now in your approval queue."
        if is_staff
        else f"Every participant in proposal <strong>{escape(proposal.proposal_code)}</strong> has accepted! Your swap has been forwarded for <strong>{escape(stage)}</strong>."
    )
    body_html = f"""
    <p style="margin:0 0 14px;">{intro}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;width:36%;">Proposal Code</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(proposal.proposal_code)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Type</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(proposal.get_proposal_type_display())}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Approval Stage</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1D4ED8;">{escape(stage)}</td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Room allocations will update atomically once final administrative approval is recorded.
    </p>
    """
    html_body = _render_email_shell(
        badge="Approval Queue" if is_staff else "All Accepted",
        title=stage,
        greeting=f"Hello {full_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Governance.",
    )
    plain_text = (
        f"Hello {full_name},\n\n"
        f"Proposal {proposal.proposal_code} ({proposal.get_proposal_type_display()}) has all participant acceptances "
        f"and is now awaiting {stage}.\n"
    )
    try:
        _send_branded_email(
            subject=f"[{stage}] Proposal {proposal.proposal_code} – LPU Hostel Portal",
            recipient_email=recipient.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending approval-ready email to %s: %s", recipient.email, exc)


def send_proposal_decision_email(recipient, proposal, *, approved, approver, remarks, participants=None):
    """Send branded decision notification email when Warden or Chief Warden approves/rejects."""
    if not _email_allowed(recipient, "email_approval_decisions"):
        return
    full_name = _user_display_name(recipient)
    approver_name = _user_display_name(approver)
    role_label = "Chief Warden" if getattr(approver, "role", "") == "CHIEF_WARDEN" else "Hostel Warden"
    req_codes, student_names = _participant_brief(proposal, participants=participants)
    status_label = "Approved" if approved else "Rejected"
    accent_bg = "#ECFDF5" if approved else "#FEF2F2"
    accent_border = "#10B981" if approved else "#DC2626"
    accent_text = "#065F46" if approved else "#7F1D1D"

    body_html = f"""
    <p style="margin:0 0 14px;">
      Proposal <strong>{escape(proposal.proposal_code)}</strong>
      ({escape(proposal.get_proposal_type_display())}) involving request(s)
      <strong>{escape(req_codes)}</strong>{f" for <strong>{escape(student_names)}</strong>" if student_names else ""}
      has been <strong>{status_label}</strong> by <strong>{escape(role_label)} {escape(approver_name)}</strong>.
    </p>
    <div style="margin:14px 0 18px;padding:14px 16px;background-color:{accent_bg};border-left:4px solid {accent_border};border-radius:8px;font-size:13px;color:{accent_text};">
      <strong>Official Remarks:</strong> {escape(remarks)}
    </div>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Sign in to the LPU Hostel Room Exchange Portal to inspect your updated room allocation and decision log.
    </p>
    """
    html_body = _render_email_shell(
        badge=f"Decision: {status_label}",
        title=f"Proposal {status_label}",
        greeting=f"Hello {full_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Governance.",
    )
    plain_text = (
        f"Hello {full_name},\n\n"
        f"Request(s) {req_codes}"
        + (f" ({student_names})" if student_names else "")
        + f" in proposal {proposal.proposal_code} has been {status_label} by {role_label} {approver_name}.\n"
        f"Remarks: {remarks}\n"
    )
    try:
        _send_branded_email(
            subject=f"Proposal {status_label} ({proposal.proposal_code}) – LPU Hostel Portal",
            recipient_email=recipient.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending decision email to %s: %s", recipient.email, exc)


def send_warden_forwarded_email(
    recipient, proposal, warden, remarks, *, is_staff, participants=None
):
    """Notify Chief Warden or participating students when a Hostel Warden approves and forwards."""
    if not _email_allowed(recipient, "email_approval_decisions"):
        return
    full_name = _user_display_name(recipient)
    warden_name = _user_display_name(warden)
    req_codes, student_names = _participant_brief(proposal, participants=participants)
    intro = (
        f"Hostel Warden <strong>{escape(warden_name)}</strong> approved request(s) "
        f"<strong>{escape(req_codes)}</strong> for <strong>{escape(student_names)}</strong> "
        f"in proposal <strong>{escape(proposal.proposal_code)}</strong> and forwarded it for Chief Warden final approval."
        if is_staff
        else f"Hostel Warden <strong>{escape(warden_name)}</strong> approved your exchange proposal "
        f"<strong>{escape(proposal.proposal_code)}</strong> ({escape(req_codes)}) and forwarded it to the Chief Warden for final approval."
    )
    body_html = f"""
    <p style="margin:0 0 14px;">{intro}</p>
    <div style="margin:14px 0 18px;padding:14px 16px;background-color:#EFF6FF;border-left:4px solid #2563EB;border-radius:8px;font-size:13px;color:#1E3A8A;">
      <strong>Warden Remarks:</strong> {escape(remarks)}
    </div>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Room allocations will update atomically as soon as Chief Warden final approval is recorded.
    </p>
    """
    html_body = _render_email_shell(
        badge="Warden Approved",
        title="Forwarded to Chief Warden",
        greeting=f"Hello {full_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Governance.",
    )
    plain_text = (
        f"Hello {full_name},\n\n"
        f"Warden {warden_name} approved {req_codes} ({student_names}) in proposal {proposal.proposal_code} "
        f"and forwarded it to Chief Warden for final approval.\nRemarks: {remarks}\n"
    )
    try:
        _send_branded_email(
            subject=f"[Chief Warden Review] {proposal.proposal_code} Approved by Warden – LPU Hostel Portal",
            recipient_email=recipient.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending forwarded email to %s: %s", recipient.email, exc)


def send_request_submitted_warden_email(warden, exchange_request):
    """Notify a Warden by email when a student submits a new exchange request touching their hostel."""
    if not _email_allowed(warden, "email_proposal_updates"):
        return
    warden_name = _user_display_name(warden)
    student_name = _user_display_name(exchange_request.student)
    from_label = _room_label(exchange_request.current_room)
    target_label = (
        _room_label(exchange_request.desired_room)
        if exchange_request.desired_room
        else (
            exchange_request.preferred_hostel.code
            if exchange_request.preferred_hostel
            else "Open Hostel Preference"
        )
    )
    body_html = f"""
    <p style="margin:0 0 14px;">
      Student <strong>{escape(student_name)}</strong> submitted room exchange request
      <strong>{escape(exchange_request.request_code)}</strong>.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;width:36%;">Current Room</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(from_label)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Requested Target</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1D4ED8;">{escape(target_label)}</td>
      </tr>
    </table>
    """
    html_body = _render_email_shell(
        badge="New Student Request",
        title="Student Exchange Request Submitted",
        greeting=f"Hello {warden_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Portal.",
    )
    plain_text = (
        f"Hello {warden_name},\n\n"
        f"Student {student_name} submitted exchange request {exchange_request.request_code}.\n"
        f"Current: {from_label} -> Target: {target_label}\n"
    )
    try:
        _send_branded_email(
            subject=f"New Exchange Request ({exchange_request.request_code}) – LPU Hostel Portal",
            recipient_email=warden.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending new-request email to %s: %s", warden.email, exc)


def send_request_rejected_email(student, exchange_request, actor, remarks):
    """Notify a student when a Warden or Chief Warden rejects an open exchange request."""
    if not _email_allowed(student, "email_approval_decisions"):
        return
    student_name = _user_display_name(student)
    actor_name = _user_display_name(actor)
    role_label = "Chief Warden" if getattr(actor, "role", "") == "CHIEF_WARDEN" else "Hostel Warden"
    body_html = f"""
    <p style="margin:0 0 14px;">
      Your exchange request <strong>{escape(exchange_request.request_code)}</strong>
      was rejected by <strong>{escape(role_label)} {escape(actor_name)}</strong>.
    </p>
    <div style="margin:14px 0 18px;padding:14px 16px;background-color:#FEF2F2;border-left:4px solid #DC2626;border-radius:8px;font-size:13px;color:#7F1D1D;">
      <strong>Official Remarks:</strong> {escape(remarks)}
    </div>
    """
    html_body = _render_email_shell(
        badge="Request Rejected",
        title="Exchange Request Rejected",
        greeting=f"Hello {student_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Governance.",
    )
    plain_text = (
        f"Hello {student_name},\n\n"
        f"Request {exchange_request.request_code} was rejected by {role_label} {actor_name}.\n"
        f"Remarks: {remarks}\n"
    )
    try:
        _send_branded_email(
            subject=f"Request Rejected ({exchange_request.request_code}) – LPU Hostel Portal",
            recipient_email=student.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending request-rejected email to %s: %s", student.email, exc)


def send_proposal_escalated_email(recipient, proposal, remarks, *, is_staff):
    """Send branded alert when a Warden escalates a proposal to Chief Warden review."""
    if not _email_allowed(recipient, "email_approval_decisions"):
        return
    full_name = f"{recipient.first_name} {recipient.last_name}".strip() or recipient.email
    intro = (
        f"A Warden escalated proposal <strong>{escape(proposal.proposal_code)}</strong> to the Chief Warden approval queue."
        if is_staff
        else f"Your swap proposal <strong>{escape(proposal.proposal_code)}</strong> was escalated to Chief Warden review."
    )
    body_html = f"""
    <p style="margin:0 0 14px;">{intro}</p>
    <div style="margin:14px 0 18px;padding:14px 16px;background-color:#F5F3FF;border-left:4px solid #7C3AED;border-radius:8px;font-size:13px;color:#4C1D95;">
      <strong>Escalation Remarks:</strong> {escape(remarks)}
    </div>
    """
    html_body = _render_email_shell(
        badge="Escalated Review",
        title="Proposal Escalated to Chief Warden",
        greeting=f"Hello {full_name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Governance.",
    )
    plain_text = (
        f"Hello {full_name},\n\n"
        f"Proposal {proposal.proposal_code} has been escalated to Chief Warden review.\n"
        f"Remarks: {remarks}\n"
    )
    try:
        _send_branded_email(
            subject=f"[Escalated] Proposal {proposal.proposal_code} – LPU Hostel Portal",
            recipient_email=recipient.email,
            plain_text=plain_text,
            html_body=html_body,
        )
    except Exception as exc:  # pragma: no cover - SMTP relay resilience
        logger.warning("Failed sending escalation email to %s: %s", recipient.email, exc)
