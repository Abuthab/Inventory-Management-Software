// Local laptop replacement for @hatch/space-sdk (server side).
// defineAction is an identity wrapper: it keeps the request/response zod
// schemas and the handler together so server/src/index.ts can dispatch them.
import { z } from "zod";

export { z };

export interface Ctx {
  db: <T>() => any;
  inference: {
    complete: (prompt: string, options?: Record<string, unknown>) => Promise<any>;
  };
  invalidateQueries: () => void;
}

export interface ActionDef<Req extends z.ZodTypeAny, Res extends z.ZodTypeAny> {
  description?: string;
  request: Req;
  response: Res;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
}

export function defineAction<Req extends z.ZodTypeAny, Res extends z.ZodTypeAny>(
  def: ActionDef<Req, Res>,
): ActionDef<Req, Res> {
  return def;
}

export type ActionsModule = Record<string, ActionDef<z.ZodTypeAny, z.ZodTypeAny>>;
