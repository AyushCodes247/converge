import "express";

declare global {
  namespace Express {
    interface User {
      publicId: string;
      username: string;
      email: string;
      userHandle: string;
      accountStatus: string;
      sessionId: string;
      profileUrl: string | null;
      avatarUrl: string | null;
      createdAt: Date;
    }

    interface Request {
      user?: User;
    }
  }
}

export {};
