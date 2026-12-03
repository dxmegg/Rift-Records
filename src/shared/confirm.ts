// A question the main process asks in the app window instead of a Windows dialog
export type ConfirmTone = "question" | "warning" | "info";

export type ConfirmOptions = {
  tone: ConfirmTone;
  message: string;
  detail?: string;
  buttons: string[];
  defaultId: number;
  cancelId: number;
};

export type ConfirmRequest = ConfirmOptions & { id: number };
