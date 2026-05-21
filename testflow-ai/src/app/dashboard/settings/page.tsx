"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type TemplateRow = { id: string; name: string; createdAt: string };

export default function SettingsPage() {
  const [key, setKey] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);

  async function refreshTemplates() {
    const res = await fetch("/api/templates", { credentials: "include" });
    const data = await res.json();
    setTemplates(Array.isArray(data) ? data : []);
  }

  useEffect(() => {
    void refreshTemplates();
  }, []);

  async function createKey() {
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "CI" }),
    });
    const data = await res.json();
    if (res.ok) setKey(data.apiKey as string);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">API keys for CI/CD integrations.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>CI API key</CardTitle>
          <CardDescription>
            Use header <code className="rounded bg-muted px-1">Authorization: Bearer tf_…</code> with{" "}
            <code className="rounded bg-muted px-1">POST /api/test/create</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button type="button" onClick={createKey}>
            Generate new key
          </Button>
          {key && (
            <div className="space-y-1">
              <Label>Your key (copy now)</Label>
              <Input readOnly value={key} className="font-mono text-xs" />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Test templates</CardTitle>
          <CardDescription>Saved from the new-test wizard (categories, devices, notifications, etc.).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {templates.length === 0 && (
            <p className="text-sm text-muted-foreground">No templates yet.</p>
          )}
          <ul className="space-y-2 text-sm">
            {templates.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
              >
                <span>{t.name}</span>
                <span className="text-xs text-muted-foreground">
                  {new Date(t.createdAt).toLocaleString()}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  onClick={async () => {
                    await fetch(`/api/templates?id=${encodeURIComponent(t.id)}`, {
                      method: "DELETE",
                      credentials: "include",
                    });
                    void refreshTemplates();
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
