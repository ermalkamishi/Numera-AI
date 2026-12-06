"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Mail, Paperclip, RefreshCw } from "lucide-react";
import { callFlowOps, messageOf } from "@/lib/flowops/client";
import type { InboxEmail } from "@/lib/flowops/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "Fill from email": pick one email from the orders inbox (GET /flowops/emails). */
export function EmailPicker({
  open,
  onOpenChange,
  noun,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  noun: string;
  onPick: (email: InboxEmail) => void;
}) {
  const [emails, setEmails] = useState<InboxEmail[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showUsed, setShowUsed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { status, data } = await callFlowOps<{ emails?: InboxEmail[]; error?: string }>(showUsed ? "emails" : "emails?status=new");
      if (status !== 200) throw new Error(messageOf(data, "Could not load the inbox."));
      setEmails(data.emails ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the inbox.");
    } finally {
      setLoading(false);
    }
  }, [showUsed]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when the dialog opens
    if (open) load();
  }, [open, load]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Fill from email</DialogTitle>
          <DialogDescription>Emails sent to the orders inbox. Pick one and FlowOps fills it in as a {noun}.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Switch id="used" checked={showUsed} onCheckedChange={setShowUsed} />
            <Label htmlFor="used" className="font-normal text-muted-foreground">
              Show emails already used
            </Label>
          </div>
          <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={cn(loading && "animate-spin")} /> Refresh
          </Button>
        </div>

        <ScrollArea className="h-[380px] rounded-lg border">
          {loading && !emails ? (
            <div className="grid h-[360px] place-items-center text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : error ? (
            <div className="grid h-[360px] place-items-center px-6 text-center text-sm text-destructive">
              <div className="space-y-3">
                <p>{error}</p>
                <Button variant="outline" size="sm" onClick={load}>
                  Try again
                </Button>
              </div>
            </div>
          ) : !emails?.length ? (
            <div className="grid h-[360px] place-items-center px-6 text-center text-sm text-muted-foreground">
              <div>
                <Mail className="mx-auto mb-2 size-6" />
                {showUsed ? "The inbox is empty." : "No new emails in the orders inbox."}
              </div>
            </div>
          ) : (
            <ul>
              {emails.map((e) => {
                const used = e.status !== "new";
                return (
                  <li key={e.messageId}>
                    <button
                      disabled={used}
                      onClick={() => onPick(e)}
                      className="flex w-full flex-col gap-0.5 border-b px-4 py-3 text-left text-sm transition-colors last:border-b-0 hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{e.from}</span>
                        {used && <Badge variant="secondary">{e.usedFor != null ? `Used · form #${e.usedFor}` : "Used"}</Badge>}
                        <span className="num shrink-0 text-xs text-muted-foreground">{when(e.receivedAt)}</span>
                      </span>
                      <span className="truncate text-foreground">{e.subject || "(no subject)"}</span>
                      <span className="line-clamp-2 text-muted-foreground">{e.snippet}</span>
                      {e.attachmentName && (
                        <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <Paperclip className="size-3" /> {e.attachmentName}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
