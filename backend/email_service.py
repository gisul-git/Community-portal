import os
from sendgrid import SendGridAPIClient
from sendgrid.helpers.mail import Mail
from dotenv import load_dotenv

load_dotenv()

SENDGRID_API_KEY = os.getenv("SENDGRID_API_KEY")
EMAIL_FROM = os.getenv("EMAIL_FROM", "no-reply@example.com")

def send_email(to_email, subject, body):
    """
    Send an email using SendGrid API.
    """
    if not SENDGRID_API_KEY:
        print("⚠️ SendGrid API key not found, skipping email send.")
        return None

    message = Mail(
        from_email=EMAIL_FROM,
        to_emails=to_email,
        subject=subject,
        plain_text_content=body
    )

    try:
        sg = SendGridAPIClient(SENDGRID_API_KEY)
        response = sg.send(message)
        print(f"✅ Email sent to {to_email}, status code {response.status_code}")
        return response.status_code
    except Exception as e:
        print(f"❌ Failed to send email to {to_email}: {str(e)}")
        return None
