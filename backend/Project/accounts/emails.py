import logging
from pathlib import Path
import threading

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils.html import escape

logger = logging.getLogger(__name__)
LOGO_PATH = Path(__file__).resolve().parent / "static" / "accounts" / "lpu-wordmark.png"
_LOGO_BYTES = LOGO_PATH.read_bytes() if LOGO_PATH.exists() else None


def run_email_task(fn):
    """Run notification email batches asynchronously over SMTP so HTTP requests stay fast."""
    backend = getattr(settings, "EMAIL_BACKEND", "")
    if backend.endswith("smtp.EmailBackend"):
        def _worker():
            try:
                fn()
            except Exception as exc:  # pragma: no cover - background SMTP resilience
                logger.warning("Async email dispatch error: %s", exc)

        threading.Thread(target=_worker, daemon=True).start()
        return
    fn()


class BrandedEmailMessage(EmailMultiAlternatives):
    """EmailMultiAlternatives that embeds inline CID images into the HTML related part."""

    def __init__(self, *args, inline_images=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.inline_images = inline_images or []

    def message(self, *args, **kwargs):
        msg = super().message(*args, **kwargs)
        html_part = msg.get_body(preferencelist=("html",))
        if html_part is not None:
            for cid, data, subtype, filename in self.inline_images:
                html_part.add_related(
                    data,
                    maintype="image",
                    subtype=subtype,
                    cid=f"<{cid}>",
                    filename=filename,
                    disposition="inline",
                )
        return msg


def _render_email_shell(*, badge, title, greeting, body_html, footer_note):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{escape(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F7FB;font-family:'Segoe UI',Arial,sans-serif;color:#1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F7FB;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E2E8F0;box-shadow:0 6px 24px rgba(15,23,42,0.06);">
          <!-- Logo Banner -->
          <tr>
            <td align="center" style="background-color:#FFFFFF;padding:24px 28px 18px;border-bottom:3px solid #F37021;">
              <img src="cid:lpu_logo" alt="Lovely Professional University" width="230" style="display:block;max-width:230px;height:auto;margin:0 auto;" />
              <p style="margin:10px 0 0;font-size:12px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#1A2B4C;">
                Hostel Room Exchange Portal
              </p>
            </td>
          </tr>

          <!-- Navy Title Strip -->
          <tr>
            <td style="background-color:#1A2B4C;padding:22px 32px;">
              <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:rgba(243,112,33,0.18);color:#FDBA74;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">
                {escape(badge)}
              </span>
              <h1 style="margin:10px 0 0;font-size:22px;line-height:1.3;font-weight:800;color:#FFFFFF;">
                {escape(title)}
              </h1>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding:28px 32px 24px;font-size:15px;line-height:1.65;color:#334155;">
              <p style="margin:0 0 16px;font-size:16px;font-weight:600;color:#0F172A;">
                {escape(greeting)}
              </p>
              {body_html}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#F8FAFC;padding:18px 32px;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.5;color:#64748B;text-align:center;">
              <p style="margin:0 0 6px;">{escape(footer_note)}</p>
              <p style="margin:0;color:#94A3B8;">
                &copy; 2026 Lovely Professional University &bull; Hostel Services Portal
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def _render_otp_box(otp, helper_text):
    return f"""
    <div style="margin:22px 0;padding:20px;background-color:#FFF7ED;border:1px dashed #F37021;border-radius:12px;text-align:center;">
      <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#9A3412;">
        One-Time Verification Code
      </p>
      <p style="margin:0;font-size:32px;font-weight:800;letter-spacing:8px;color:#1A2B4C;font-family:'Courier New',monospace;">
        {escape(otp)}
      </p>
      <p style="margin:10px 0 0;font-size:12px;color:#64748B;">
        {escape(helper_text)}
      </p>
    </div>"""


def _send_branded_email(*, subject, recipient_email, plain_text, html_body):
    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@lpu.co.in")
    inline_images = (
        [("lpu_logo", _LOGO_BYTES, "png", "lpu-wordmark.png")] if _LOGO_BYTES else []
    )

    message = BrandedEmailMessage(
        subject=subject,
        body=plain_text,
        from_email=from_email,
        to=[recipient_email],
        inline_images=inline_images,
    )
    message.attach_alternative(html_body, "text/html")
    message.send(fail_silently=False)


def send_registration_otp_email(email, full_name, otp):
    display_name = full_name.strip() or "Student"
    body_html = (
        "<p style=\"margin:0 0 12px;\">"
        "Thank you for registering on the <strong>LPU Hostel Room Exchange Portal</strong>. "
        "Please use the verification code below to confirm your university email and activate your account:"
        "</p>"
        + _render_otp_box(otp, "This code is valid for 10 minutes. Do not share it with anyone.")
        + "<p style=\"margin:0;font-size:13px;color:#64748B;\">"
        "If you did not request this registration, you can safely ignore this email."
        "</p>"
    )
    html_body = _render_email_shell(
        badge="Email Verification",
        title="Verify Your University Email",
        greeting=f"Hello {display_name},",
        body_html=body_html,
        footer_note="Need help? Contact LPU Hostel Support at hostel.exchange@lpu.co.in.",
    )
    plain_text = (
        f"Hello {display_name},\n\n"
        f"Your LPU Hostel Room Exchange verification code is: {otp}\n"
        "This code expires in 10 minutes. Do not share it with anyone.\n"
    )
    _send_branded_email(
        subject="Verify Your Email – LPU Hostel Room Exchange",
        recipient_email=email,
        plain_text=plain_text,
        html_body=html_body,
    )


def send_welcome_email(user):
    full_name = f"{user.first_name} {user.last_name}".strip() or user.email
    role_label = dict(user.ROLE_CHOICES).get(user.role, user.role)
    hostel_info = user.hostel or "Not assigned"
    room_info = user.room or "Not assigned"
    reg_info = user.reg_no or "Not provided"

    body_html = f"""
    <p style="margin:0 0 14px;">
      Congratulations! Your account on the <strong>LPU Hostel Room Exchange Portal</strong> has been successfully verified and activated.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;width:42%;">Role</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(role_label)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Registration / ID</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(reg_info)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Hostel</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(hostel_info)}</td>
      </tr>
      <tr>
        <td style="padding:6px 12px;font-size:13px;color:#64748B;">Room</td>
        <td style="padding:6px 12px;font-size:13px;font-weight:700;color:#1A2B4C;">{escape(room_info)}</td>
      </tr>
    </table>
    <p style="margin:0;font-size:14px;color:#334155;">
      You can now sign in to submit room exchange requests, track multi-party proposals, and receive real-time approval updates.
    </p>
    """
    html_body = _render_email_shell(
        badge="Welcome Aboard",
        title="Welcome to LPU Hostel Exchange!",
        greeting=f"Hello {full_name},",
        body_html=body_html,
        footer_note="Official Hostel Services · Lovely Professional University, Phagwara, Punjab.",
    )
    plain_text = (
        f"Hello {full_name},\n\n"
        "Welcome to the LPU Hostel Room Exchange Portal! Your account is now verified and active.\n"
        f"Role: {role_label} | Reg No: {reg_info} | Hostel: {hostel_info} | Room: {room_info}\n"
    )
    _send_branded_email(
        subject="Welcome to LPU Hostel Room Exchange Portal!",
        recipient_email=user.email,
        plain_text=plain_text,
        html_body=html_body,
    )


def send_password_reset_otp_email(email, otp):
    body_html = (
        "<p style=\"margin:0 0 12px;\">"
        "We received a request to reset the password for your <strong>LPU Hostel Room Exchange</strong> account. "
        "Enter the 6-digit verification code below to continue:"
        "</p>"
        + _render_otp_box(otp, "This code expires in 10 minutes.")
        + "<p style=\"margin:0;font-size:13px;color:#64748B;\">"
        "If you did not request a password reset, please ignore this email — your password will remain unchanged."
        "</p>"
    )
    html_body = _render_email_shell(
        badge="Account Recovery",
        title="Password Reset Verification",
        greeting="Hello,",
        body_html=body_html,
        footer_note="Security alert from LPU Hostel Room Exchange Portal.",
    )
    plain_text = (
        "Hello,\n\n"
        f"Your LPU Hostel Room Exchange password reset OTP is: {otp}\n"
        "This code expires in 10 minutes. If you didn't request this, ignore this email.\n"
    )
    _send_branded_email(
        subject="Password Reset Code – LPU Hostel Room Exchange",
        recipient_email=email,
        plain_text=plain_text,
        html_body=html_body,
    )
