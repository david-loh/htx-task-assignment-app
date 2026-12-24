export interface ApiError {
  error: {
    message: string;
    details?: { path: string; message: string }[];
  };
}
