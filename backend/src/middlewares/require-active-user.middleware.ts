import type { RequestHandler } from "express";
import { AppError } from "@utils/general.util.js";

const requireActiveUser: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    throw new AppError("Unauthorized.", 401);
  }

  if (req.user.accountStatus !== "active") {
    throw new AppError(
      "Please verify your email address to access this resource.",
      403,
    );
  }

  next();
};

export default requireActiveUser;
