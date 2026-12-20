import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { ZodType } from "zod";

import { asyncHandler } from "@utils/general.util.js";

const validate = (schema: ZodType): RequestHandler => {
  return asyncHandler(
    async (req: Request, _res: Response, next: NextFunction) => {
      const parsedData = await schema.parseAsync({
        body: req.body,
        params: req.params,
        query: req.query,
      });

      if (typeof parsedData !== "object" || parsedData === null) {
        next();
        return;
      }

      if ("body" in parsedData) {
        req.body = parsedData.body;
      }

      if ("params" in parsedData) {
        req.params = parsedData.params as typeof req.params;
      }

      if ("query" in parsedData) {
        Object.defineProperty(req, "query", {
          configurable: true,
          enumerable: true,
          writable: true,
          value: parsedData.query,
        });
      }

      next();
    },
  );
};

export default validate;
