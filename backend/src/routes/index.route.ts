import { Router } from "express";
import { router as userRouter } from "./users/index.route.js";
import { router as workspaceRouter } from "./workspaces/index.route.js";

const router: Router = Router();

router.use("/users", userRouter);

router.use("/workspaces", workspaceRouter);

export default router;
