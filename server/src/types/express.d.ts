/**
 * Express request augmentation. The backend adds a request id to every request.
 */
declare global {
  namespace Express {
    interface Request {
      id: string;
    }
  }
}

export {};
