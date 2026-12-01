from django.utils.html import escape

from accounts.emails import _render_email_shell, _send_branded_email


def send_contact_greeting_email(inquiry):
    """Send a branded confirmation/greeting email to the user who submitted Contact Us."""
    reg_display = inquiry.reg_no.strip() or "Not provided"
    body_html = f"""
    <p style="margin:0 0 14px;">
      Thank you for reaching out to the <strong>LPU Hostel Room Exchange Portal</strong> support desk!
      We have received your query and shared it with our <strong>Chief Warden</strong> and
      <strong>Hostel Administration</strong> team.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;width:36%;">Ticket Reference</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">#LPU-{inquiry.id}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Name</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(inquiry.name)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Registration No.</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(reg_display)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Subject</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(inquiry.subject)}</td>
      </tr>
    </table>
    <div style="margin:16px 0 18px;padding:14px 16px;background-color:#FFF7ED;border-left:4px solid #F37021;border-radius:8px;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#9A3412;">
        Your Message
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#1E293B;white-space:pre-wrap;">{escape(inquiry.message)}</p>
    </div>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Our hostel officials will review your request and reply to <strong>{escape(inquiry.email)}</strong> shortly.
    </p>
    """
    html_body = _render_email_shell(
        badge="Support Greeting",
        title="We Received Your Inquiry!",
        greeting=f"Hello {inquiry.name},",
        body_html=body_html,
        footer_note="Lovely Professional University · Hostel Room Exchange Support Desk.",
    )
    plain_text = (
        f"Hello {inquiry.name},\n\n"
        "Thank you for contacting LPU Hostel Room Exchange Portal.\n"
        f"Ticket Reference: #LPU-{inquiry.id}\n"
        f"Registration No.: {reg_display}\n"
        f"Subject: {inquiry.subject}\n"
        f"Message:\n{inquiry.message}\n\n"
        "Our Chief Warden and Hostel Administration team has been notified and will respond soon.\n"
    )
    _send_branded_email(
        subject=f"Query Received (#LPU-{inquiry.id}) – LPU Hostel Room Exchange",
        recipient_email=inquiry.email,
        plain_text=plain_text,
        html_body=html_body,
    )


def send_staff_contact_alert_email(staff_user, inquiry):
    """Notify a Chief Warden or Hostel Admin at their registered email about a new inquiry."""
    staff_name = f"{staff_user.first_name} {staff_user.last_name}".strip() or staff_user.email
    role_label = dict(staff_user.ROLE_CHOICES).get(staff_user.role, staff_user.role)
    reg_display = inquiry.reg_no.strip() or "Not provided"

    body_html = f"""
    <p style="margin:0 0 14px;">
      A new contact query has been submitted on the <strong>LPU Hostel Room Exchange Portal</strong>
      and routed to your <strong>{escape(role_label)}</strong> inbox and notification panel:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;width:36%;">Ticket ID</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">#LPU-{inquiry.id}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Sender Name</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(inquiry.name)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Registration No.</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(reg_display)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Sender Email</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1D4ED8;">
          <a href="mailto:{escape(inquiry.email)}" style="color:#1D4ED8;text-decoration:none;">{escape(inquiry.email)}</a>
        </td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Subject</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(inquiry.subject)}</td>
      </tr>
    </table>
    <div style="margin:16px 0 18px;padding:14px 16px;background-color:#FFF7ED;border-left:4px solid #F37021;border-radius:8px;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#9A3412;">
        Message Details
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#1E293B;white-space:pre-wrap;">{escape(inquiry.message)}</p>
    </div>
    <p style="margin:0;font-size:13px;color:#64748B;">
      Sign in to the LPU Hostel Room Exchange Portal to view this query in your Notifications panel.
    </p>
    """
    html_body = _render_email_shell(
        badge=f"{role_label} Alert",
        title="New Contact Inquiry Received",
        greeting=f"Hello {staff_name},",
        body_html=body_html,
        footer_note="Automated notification from LPU Hostel Room Exchange Portal.",
    )
    plain_text = (
        f"Hello {staff_name},\n\n"
        f"New Contact Query (#LPU-{inquiry.id}) received:\n"
        f"Name: {inquiry.name}\n"
        f"Registration No.: {reg_display}\n"
        f"Email: {inquiry.email}\n"
        f"Subject: {inquiry.subject}\n\n"
        f"Message:\n{inquiry.message}\n"
    )
    _send_branded_email(
        subject=f"[Contact Query] {inquiry.subject} – {inquiry.name}",
        recipient_email=staff_user.email,
        plain_text=plain_text,
        html_body=html_body,
    )
