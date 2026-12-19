import { Router } from "express";

export const router : Router = Router();

router.get("/", (_req,res) => {
    return res.status(200).json({
        success : true,
        message : "Workspace router configured."
    });
});