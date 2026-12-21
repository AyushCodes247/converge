import crypto from "node:crypto";
import redis from "@configs/redis.config.js";

const OTP_TTL = 5 * 60;

const hashOtp = (otp: string): string =>
  crypto.createHash("sha256").update(otp).digest("hex");

const getOtpKey = (publicId: string): string => {
  return `otp:${publicId}`;
};

const VERIFY_AND_DELETE_OTP_LUA_SCRIPT = `
  local storedOtp = redis.call("GET", KEYS[1])

  if not storedOtp then
    return 0
  end

  if storedOtp ~= ARGV[1] then
    return 0
  end

  redis.call("DEL", KEYS[1])

  return 1
`;

export const storeOtp = async (
  publicId: string,
  otp: string,
): Promise<void> => {
  await redis.set(getOtpKey(publicId), hashOtp(otp), "EX", OTP_TTL);
};

export const verifyOtp = async (
  publicId: string,
  otp: string,
): Promise<boolean> => {
  const result = await redis.eval(
    VERIFY_AND_DELETE_OTP_LUA_SCRIPT,
    1,
    getOtpKey(publicId),
    hashOtp(otp),
  );

  return Number(result) === 1;
};

export const deleteOtp = async (publicId: string): Promise<void> => {
  await redis.del(getOtpKey(publicId));
};

export const getOtpTTL = async (publicId: string): Promise<number> => {
  return redis.ttl(getOtpKey(publicId));
};
