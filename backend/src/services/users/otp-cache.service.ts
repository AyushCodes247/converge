import crypto from "node:crypto";
import redis from "@configs/redis.config.js";

const OTP_TTL = 5 * 60;

const hashOtp = (otp: string): string =>
  crypto.createHash("sha256").update(otp).digest("hex");

const getOtpKey = (publicId : string) : string => {
    return `otp:${publicId}`;
};

export const storeOtp = async (publicId: string, otp: string): Promise<void> => {
  await redis.set(getOtpKey(publicId), hashOtp(otp), "EX", OTP_TTL);
};

export const verifyOtp = async (
  publicId: string,
  otp: string,
): Promise<boolean> => {
  const storedOtp = await redis.get(getOtpKey(publicId));

  if (!storedOtp) {
    return false;
  }

  return storedOtp === hashOtp(otp);
};

export const deleteOtp = async (publicId: string): Promise<void> => {
  await redis.del(getOtpKey(publicId));
};

export const getOtpTTL = async (publicId: string): Promise<number> => {
  return redis.ttl(getOtpKey(publicId));
};