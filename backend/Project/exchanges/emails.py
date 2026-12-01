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


def send_proposal_decision_email(recipient, proposal, *, approved, approver, remarks):
    """Send branded decision notification email when Warden or Chief Warden approves/rejects."""
    if not _email_allowed(recipient, "email_approval_decisions"):
        return
    full_name = f"{recipient.first_name} {recipient.last_name}".strip() or recipient.email
    approver_name = f"{approver.first_name} {approver.last_name}".strip() or approver.email
    status_label = "Approved" if approved else "Rejected"
    accent_bg = "#ECFDF5" if approved else "#FEF2F2"
    accent_border = "#10B981" if approved else "#DC2626"
    accent_text = "#065F46" if approved else "#7F1D1D"

    body_html = f"""
    <p style="margin:0 0 14px;">
      Proposal <strong>{escape(proposal.proposal_code)}</strong>
      ({escape(proposal.get_proposal_type_display())}) has been <strong>{status_label}</strong>
      by <strong>{escape(approver_name)}</strong> ({escape(approver.role)}).
    </p>
    <div style="margin:14px 0 18px;padding:14px 16px;background-color:{accent_bg};border-left:4px solid {accent_border};border-radius:8px;font-size:13px;color:{accent_text};">
      <strong>Official Remarks:</strong> {escape(remarks)}
    </div>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Sign in to the LPU Hostel Room Exchange Portal to inspect full decision details.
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
        f"Proposal {proposal.proposal_code} has been {status_label} by {approver_name} ({approver.role}).\n"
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
