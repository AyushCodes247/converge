import db from "@/index.js";
import { and, eq, isNull } from "drizzle-orm";
import { usersTable } from "@schemas/users/users.schema";

import { storeOtp, verifyOtp, deleteOtp } from "./otp-cache.service.js";

import { otpGenerator, AppError } from "@utils/general.util.js";

import type { SentMessageInfo } from "nodemailer";
import transporter from "@configs/mail.config.js";
import env from "@configs/env.config.js";

export interface OtpData {
  username: string;
  email: string;
  publicId: string;
}

export interface OtpResponse {
  messageId: string;
  accepted?: string[];
  rejected?: string[];
}

export interface VerifyOtpData {
  publicId: string;
  otp: string;
}

export interface VerifyOtpResponse {
  isVerified: boolean;
}

class OtpService {
  async sendVerificationOtp(data: OtpData): Promise<OtpResponse> {
    const otp = otpGenerator();

    try {
      // Store the hashed OTP in Redis.
      await storeOtp(data.publicId, otp);

      const info: SentMessageInfo = await transporter.sendMail({
        from: {
          name: "Converge",
          address: env.MAIL_USER,
        },
        to: data.email,
        subject: "Verify Your Converge Account",
        html: `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Email Verification</title>
</head>

<body style="margin:0;padding:0;background:#f4f7fb;font-family:Arial,Helvetica,sans-serif;">

  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 0;">
    <tr>
      <td align="center">

        <table
          width="600"
          cellpadding="0"
          cellspacing="0"
          style="
            max-width:600px;
            width:100%;
            background:#ffffff;
            border-radius:12px;
            padding:40px;
            box-shadow:0 6px 20px rgba(0,0,0,.08);
          "
        >

          <tr>
            <td align="center">

              <h1 style="margin:0;color:#5B8CFF;font-size:30px;">
                Converge
              </h1>

              <p style="margin-top:8px;font-size:15px;color:#64748b;">
                Where worlds come together.
              </p>

            </td>
          </tr>

          <tr>
            <td style="padding-top:35px;">

              <h2 style="margin:0;font-size:24px;color:#0f172a;">
                Hello ${this.escapeHtml(data.username)},
              </h2>

              <p style="margin-top:18px;font-size:16px;line-height:1.7;color:#475569;">
                Thank you for creating your Converge account.
                Use the verification code below to verify your email address.
              </p>

            </td>
          </tr>

          <tr>
            <td align="center" style="padding:35px 0;">

              <div style="
                display:inline-block;
                padding:18px 40px;
                background:#5B8CFF;
                color:#ffffff;
                font-size:34px;
                font-weight:bold;
                letter-spacing:12px;
                border-radius:10px;
              ">
                ${otp}
              </div>

            </td>
          </tr>

          <tr>
            <td>

              <p style="font-size:15px;line-height:1.7;color:#475569;">
                This verification code is valid for
                <strong>5 minutes</strong>.
              </p>

              <p style="font-size:15px;line-height:1.7;color:#475569;">
                If you didn't create this account, you can safely ignore this email.
              </p>

            </td>
          </tr>

          <tr>
            <td style="
              padding-top:25px;
              border-top:1px solid #e2e8f0;
              text-align:center;
            ">

              <p style="margin:0;font-size:13px;color:#94a3b8;">
                © ${new Date().getFullYear()} Converge. All rights reserved.
              </p>

            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
`,
      });

      return {
        messageId: info.messageId,
        accepted: info.accepted as string[],
        rejected: info.rejected as string[],
      };
    } catch (error) {
      // Remove the OTP if email delivery fails.
      try {
        await deleteOtp(data.publicId);
      } catch {
        // Preserve the original email delivery error.
      }

      throw new AppError(
        "Failed to send verification email.",
        500,
        error instanceof Error ? error : undefined,
      );
    }
  }

  async verifyEmailOtp(data: VerifyOtpData): Promise<VerifyOtpResponse> {
    // Confirm that the authenticated user is awaiting verification.
    const [user] = await db
      .select({
        publicId: usersTable.publicId,
      })
      .from(usersTable)
      .where(
        and(
          eq(usersTable.publicId, data.publicId),
          eq(usersTable.accountStatus, "pending_verification"),
          isNull(usersTable.deletedAt),
        ),
      )
      .limit(1);

    if (!user) {
      throw new AppError("User not found or email already verified.", 404);
    }

    // Atomically validate and consume the OTP in Redis.
    const isValidOtp = await verifyOtp(data.publicId, data.otp);

    if (!isValidOtp) {
      throw new AppError("Invalid or expired OTP.", 400);
    }

    // Activate the account after successful OTP verification.
    const [verifiedUser] = await db
      .update(usersTable)
      .set({
        emailVerifiedAt: new Date(),
        accountStatus: "active",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(usersTable.publicId, data.publicId),
          eq(usersTable.accountStatus, "pending_verification"),
          isNull(usersTable.deletedAt),
        ),
      )
      .returning({
        publicId: usersTable.publicId,
      });

    if (!verifiedUser) {
      throw new AppError(
        "Unable to verify email. Account status has changed.",
        409,
      );
    }

    return {
      isVerified: true,
    };
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      };

      return entities[character] ?? character;
    });
  }
}

export default new OtpService();
