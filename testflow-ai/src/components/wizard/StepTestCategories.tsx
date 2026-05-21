"use client";

import { useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { TEST_CATEGORIES, estimateMinutes } from "@/types/test-categories";
import type { TestCategoryId } from "@/types/wizard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { Sparkles } from "lucide-react";

export type StepTestCategoriesProps = {
  categories: Record<TestCategoryId, boolean>;
  subOptions: Record<string, boolean>;
  onCategoriesChange: (next: Record<TestCategoryId, boolean>) => void;
  onSubOptionsChange: (next: Record<string, boolean>) => void;
  figmaUploadSlot?: React.ReactNode;
  className?: string;
};

function allSubIds() {
  return TEST_CATEGORIES.flatMap((c) => c.subTests.map((s) => s.id));
}

function emptySubs(): Record<string, boolean> {
  return Object.fromEntries(allSubIds().map((id) => [id, false]));
}

export function StepTestCategories({
  categories,
  subOptions,
  onCategoriesChange,
  onSubOptionsChange,
  figmaUploadSlot,
  className,
}: StepTestCategoriesProps) {
  const selected = useMemo(
    () => Object.entries(subOptions).filter(([, v]) => v).map(([k]) => k),
    [subOptions]
  );
  const eta = estimateMinutes(selected);

  const toggleCategory = (id: TestCategoryId) => {
    const turningOn = !categories[id];
    const nextCats = { ...categories, [id]: turningOn };
    if (!turningOn) {
      const cat = TEST_CATEGORIES.find((c) => c.id === id);
      if (cat) {
        const nextSubs = { ...subOptions };
        for (const s of cat.subTests) {
          nextSubs[s.id] = false;
        }
        onSubOptionsChange(nextSubs);
      }
    }
    onCategoriesChange(nextCats);
  };

  const toggleSub = (id: string, value: boolean) => {
    onSubOptionsChange({ ...subOptions, [id]: value });
  };

  const selectAll = () => {
    const cats = { ...categories };
    (Object.keys(cats) as TestCategoryId[]).forEach((k) => {
      cats[k] = true;
    });
    const subs = emptySubs();
    allSubIds().forEach((id) => {
      subs[id] = true;
    });
    onCategoriesChange(cats);
    onSubOptionsChange(subs);
  };

  const presetQuick = () => {
    const cats = { ...categories };
    (Object.keys(cats) as TestCategoryId[]).forEach((k) => {
      cats[k] = false;
    });
    cats.ui = true;
    cats.functional = true;
    cats.performance = true;
    const subs = emptySubs();
    ["ui.visualRegression", "ui.colorContrast", "fn.links", "perf.cwv", "perf.loadTime"].forEach((id) => {
      subs[id] = true;
    });
    onCategoriesChange(cats);
    onSubOptionsChange(subs);
  };

  const presetFull = () => {
    selectAll();
  };

  const presetSecurity = () => {
    const cats = { ...categories };
    (Object.keys(cats) as TestCategoryId[]).forEach((k) => {
      cats[k] = false;
    });
    cats.security = true;
    const subs = emptySubs();
    TEST_CATEGORIES.find((c) => c.id === "security")?.subTests.forEach((s) => {
      subs[s.id] = true;
    });
    onCategoriesChange(cats);
    onSubOptionsChange(subs);
  };

  const presetPerf = () => {
    const cats = { ...categories };
    (Object.keys(cats) as TestCategoryId[]).forEach((k) => {
      cats[k] = false;
    });
    cats.performance = true;
    const subs = emptySubs();
    const perfFocus = ["perf.cwv", "perf.loadTime", "perf.ttfb"];
    perfFocus.forEach((id) => {
      subs[id] = true;
    });
    onCategoriesChange(cats);
    onSubOptionsChange(subs);
  };

  const selectAllInCategory = (catId: TestCategoryId) => {
    const cat = TEST_CATEGORIES.find((c) => c.id === catId);
    if (!cat) return;
    const next = { ...subOptions };
    cat.subTests.forEach((s) => {
      next[s.id] = true;
    });
    onCategoriesChange({ ...categories, [catId]: true });
    onSubOptionsChange(next);
  };

  /** Turn category off and clear every sub-test in it (mirror of “Select all in category”). */
  const clearAllInCategory = (catId: TestCategoryId) => {
    const cat = TEST_CATEGORIES.find((c) => c.id === catId);
    if (!cat) return;
    const next = { ...subOptions };
    cat.subTests.forEach((s) => {
      next[s.id] = false;
    });
    onCategoriesChange({ ...categories, [catId]: false });
    onSubOptionsChange(next);
  };

  const countForCategory = (catId: TestCategoryId) => {
    const cat = TEST_CATEGORIES.find((c) => c.id === catId);
    if (!cat) return 0;
    return cat.subTests.filter((s) => subOptions[s.id]).length;
  };

  const showFigmaSlot = !!subOptions["ui.figmaCompare"] && categories.ui;

  return (
    <div className={cn("space-y-6", className)}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Select what you want to test</h2>
          <p className="text-sm text-muted-foreground">Expand a category to configure granular checks.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary" className="gap-1">
            <Sparkles className="h-3 w-3" />
            ~{eta} min est.
          </Badge>
          <Badge variant="outline">{selected.length} sub-tests</Badge>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={selectAll}>
          Select all
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={presetQuick}>
          Quick check
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={presetFull}>
          Full audit
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={presetSecurity}>
          Security focus
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={presetPerf}>
          Performance focus
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TEST_CATEGORIES.map((cat) => {
          const isOn = categories[cat.id];
          return (
            <motion.div
              key={cat.id}
              layout
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
            >
              <Card
                className={cn(
                  "border-border/80 bg-card/50 transition-shadow",
                  isOn && "ring-2 ring-primary/50 shadow-lg"
                )}
                style={{ borderColor: isOn ? `${cat.color}55` : undefined }}
              >
                <CardHeader
                  className="cursor-pointer space-y-2 pb-2 select-none"
                  onClick={() => toggleCategory(cat.id as TestCategoryId)}
                  aria-expanded={isOn}
                  aria-controls={`category-subs-${cat.id}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl" aria-hidden>
                        {cat.icon}
                      </span>
                      <div>
                        <CardTitle className="text-lg">{cat.title}</CardTitle>
                        <CardDescription className="line-clamp-2">{cat.description}</CardDescription>
                      </div>
                    </div>
                    <Checkbox
                      checked={isOn}
                      onCheckedChange={() => toggleCategory(cat.id as TestCategoryId)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Toggle ${cat.title}`}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{cat.subTests.length} tests</span>
                    <Badge variant="outline">{countForCategory(cat.id)} selected</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3" id={`category-subs-${cat.id}`}>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto justify-start px-0 py-1 text-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectAllInCategory(cat.id as TestCategoryId);
                      }}
                    >
                      Select all in category
                    </Button>
                    {isOn && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-auto justify-start px-0 py-1 text-xs text-muted-foreground hover:text-foreground"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearAllInCategory(cat.id as TestCategoryId);
                        }}
                      >
                        Clear category
                      </Button>
                    )}
                  </div>
                  <AnimatePresence initial={false}>
                    {isOn && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="min-h-0"
                      >
                        <Separator className="mb-3" />
                        <ScrollArea className="h-56 pr-3">
                          <div className="space-y-2">
                            {cat.subTests.map((st) => (
                              <div
                                key={st.id}
                                className="flex items-start gap-2 rounded-md border border-border/60 bg-background/40 p-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Checkbox
                                  id={st.id}
                                  checked={!!subOptions[st.id]}
                                  onCheckedChange={(c) => toggleSub(st.id, !!c)}
                                />
                                <div className="space-y-1">
                                  <Label htmlFor={st.id} className="text-sm font-normal leading-snug">
                                    {st.label}
                                  </Label>
                                  <div className="flex flex-wrap gap-1">
                                    <Badge variant="outline" className="text-[10px] uppercase">
                                      {st.severity}
                                    </Badge>
                                    {st.requiresFigma && (
                                      <Badge variant="secondary" className="text-[10px]">
                                        Figma
                                      </Badge>
                                    )}
                                    {st.requiresAuth && (
                                      <Badge variant="secondary" className="text-[10px]">
                                        Auth
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </ScrollArea>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      <AnimatePresence>
        {showFigmaSlot && figmaUploadSlot && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="rounded-lg border border-primary/30 bg-primary/5 p-4"
          >
            <div className="mb-2 flex items-center gap-2">
              <span className="text-lg">🎯</span>
              <div>
                <p className="font-medium">Figma comparison</p>
                <p className="text-xs text-muted-foreground">Upload or paste a design export for pixel + AI diff.</p>
              </div>
            </div>
            {figmaUploadSlot}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
