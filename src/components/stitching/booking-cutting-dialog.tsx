import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { calculateCuttingPlan } from "@/lib/cutting/engine";
import { formatCalculatedValue } from "@/lib/cutting/formula-parser";
import { calculateMaterialLayout, type FabricMode } from "@/lib/cutting/layout-engine";
import { generateLayoutSvg } from "@/lib/cutting/layout-svg-generator";
import { generatePieceSvg } from "@/lib/cutting/svg-generator";
import type {
  AllowanceUnit,
  CuttingSettings,
  DraftingRule,
  PatternDiagramConfig,
  PatternPiece,
} from "@/lib/cutting/types";
import {
  getBookingCuttingData,
  verifyBookingDrawing,
} from "@/lib/stitching/stitching.functions";
import type { BookingCuttingData } from "@/lib/stitching/types";

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function downloadSvg(svg: string, filename: string) {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function BookingCuttingDialog({
  bookingId,
  bookingNumber,
  open,
  onOpenChange,
  canVerify = false,
  onVerified,
}: {
  bookingId: string | null;
  bookingNumber?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canVerify?: boolean;
  onVerified?: () => void | Promise<void>;
}) {
  const getCuttingFn = useServerFn(getBookingCuttingData);
  const verifyFn = useServerFn(verifyBookingDrawing);

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<BookingCuttingData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [outputUnit, setOutputUnit] = useState<AllowanceUnit>("inch");
  const [fabricMode, setFabricMode] = useState<FabricMode>("open");
  const [materialWidth, setMaterialWidth] = useState("44");
  const [materialLength, setMaterialLength] = useState("98");
  const [gap, setGap] = useState("0.25");
  const [oneWayPrint, setOneWayPrint] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [verifyNote, setVerifyNote] = useState("");
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!open || !bookingId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);

    void getCuttingFn({ data: { bookingId } })
      .then((res) => {
        if (!active) return;
        if (!res.ok || !res.cutting) {
          setError(res.error ?? "വിവരങ്ങൾ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല (Failed to load)");
          return;
        }
        setData(res.cutting);
        setVerifyNote(res.cutting.cuttingVerifiedNote ?? "");
        const lc = res.cutting.layoutConfig;
        if (lc) {
          setOutputUnit(lc.outputUnit);
          setFabricMode(lc.fabricMode);
          setMaterialWidth(String(lc.materialWidth));
          setMaterialLength(String(lc.materialLength));
          setGap(String(lc.gap));
          setOneWayPrint(lc.oneWayPrint);
        } else {
          const u = res.cutting.settings.easeUnit;
          setOutputUnit(u);
          setFabricMode("open");
          setMaterialWidth(u === "cm" ? "112" : "44");
          setMaterialLength(u === "cm" ? "250" : "98");
          setGap(u === "cm" ? "0.65" : "0.25");
          setOneWayPrint(false);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, bookingId, getCuttingFn]);

  const diagramConfigs = useMemo(() => {
    const map: Record<string, PatternDiagramConfig> = {};
    for (const p of data?.pieces ?? []) {
      map[p.id] = p.diagramConfig;
    }
    return map;
  }, [data]);

  const result = useMemo(() => {
    if (!data) return null;
    return calculateCuttingPlan({
      pieces: data.pieces as unknown as PatternPiece[],
      settings: data.settings as unknown as CuttingSettings,
      rules: data.rules as unknown as DraftingRule[],
      measurements: data.measurementValues,
      measurementUnit: data.measurementUnit,
      outputUnit,
    });
  }, [data, outputUnit]);

  const layoutResult = useMemo(() => {
    if (!result || result.pieces.length === 0) return null;
    const w = Number(materialWidth);
    const l = Number(materialLength);
    const g = Number(gap);
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(l) || l <= 0) return null;
    return calculateMaterialLayout({
      pieces: result.pieces,
      materialWidth: w,
      materialLength: l,
      unit: outputUnit,
      fabricMode,
      gap: Number.isFinite(g) && g >= 0 ? g : outputUnit === "cm" ? 0.65 : 0.25,
      oneWayPrint,
    });
  }, [result, materialWidth, materialLength, gap, outputUnit, fabricMode, oneWayPrint]);

  async function handleVerify() {
    if (!data) return;
    const w = Number(materialWidth);
    const l = Number(materialLength);
    const g = Number(gap);
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(l) || l <= 0) {
      toast.error("സാധുവായ തുണി അളവ് നൽകുക (Enter valid material width & length)");
      return;
    }
    setVerifying(true);
    try {
      const res = await verifyFn({
        data: {
          bookingId: data.bookingId,
          note: verifyNote.trim() || undefined,
          layoutConfig: {
            outputUnit,
            fabricMode,
            materialWidth: w,
            materialLength: l,
            gap: Number.isFinite(g) && g >= 0 ? g : outputUnit === "cm" ? 0.65 : 0.25,
            oneWayPrint,
          },
        },
      });
      if (!res.ok) {
        toast.error(res.error ?? "അംഗീകരിക്കാൻ കഴിഞ്ഞില്ല");
        return;
      }
      toast.success("കട്ടിംഗ് ഡ്രോയിംഗ് അംഗീകരിച്ചു (Drawing verified)");
      if (onVerified) await onVerified();
      onOpenChange(false);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            അളവുകളും സ്മാർട്ട് കട്ടിംഗ് ഡ്രോയിംഗും (Measurements &amp; Cutting Drawing)
            {bookingNumber ? ` · ${bookingNumber}` : ""}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            കട്ടിംഗ് ഡാറ്റ ലോഡ് ചെയ്യുന്നു... (Loading cutting data...)
          </div>
        ) : error ? (
          <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            {error}
          </p>
        ) : data && result ? (
          <div className="space-y-5">
            {/* Safety Warning */}
            <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/60 p-3 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" />
              <p>
                <strong>ശ്രദ്ധിക്കുക (Visual Guide):</strong> ഈ ഡയഗ്രങ്ങൾ ദൃശ്യ സഹായി മാത്രമാണ്.
                യഥാർത്ഥ തുണിയിൽ മുറിക്കുന്നതിന് മുമ്പ് പാറ്റേൺ എക്സ്പെർട്ട് സാമ്പിൾ തുണിയിൽ
                പരിശോധിച്ച് ഉറപ്പാക്കണം. (These diagrams are visual guides; verify on sample fabric
                before production cutting.)
              </p>
            </div>

            {/* Summary & Verification Status */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm">
                <span className="font-semibold text-foreground">{data.modelName}</span>{" "}
                <span className="text-muted-foreground">
                  ({data.modelCode} · v{data.modelVersion})
                </span>
              </div>
              {data.cuttingVerifiedAt ? (
                <Badge variant="default" className="gap-1">
                  <CheckCircle2 className="size-3.5" />
                  ഡ്രോയിംഗ് അംഗീകരിച്ചു (Verified{" "}
                  {new Date(data.cuttingVerifiedAt).toLocaleDateString()})
                </Badge>
              ) : (
                <Badge variant="secondary">
                  അംഗീകാരം കാത്തിരിക്കുന്നു (Not Verified Yet)
                </Badge>
              )}
            </div>

            {/* Customer Measurements */}
            <Card className="rounded-xl">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">
                  ഉപഭോക്താവിന്റെ അളവുകൾ (Customer Measurements · {data.measurementUnit.toUpperCase()})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.measurementDisplay.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    അളവുകൾ ലഭ്യമല്ല (No measurements recorded).
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {data.measurementDisplay.map((m) => (
                      <div
                        key={m.key}
                        className="rounded-lg border bg-background px-3 py-2 text-xs"
                      >
                        <p className="truncate text-muted-foreground">
                          {m.nameMl} ({m.nameEn})
                        </p>
                        <p className="font-semibold text-foreground">
                          {m.value} {m.unit}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
                {data.measurementNotes ? (
                  <p className="pt-1 text-xs text-muted-foreground">
                    കുറിപ്പ് (Notes):{" "}
                    <span className="text-foreground">{data.measurementNotes}</span>
                  </p>
                ) : null}
              </CardContent>
            </Card>

            {/* Controls */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="space-y-1">
                <Label className="text-xs">യൂണിറ്റ് (Unit)</Label>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={outputUnit === "inch" ? "default" : "outline"}
                    onClick={() => setOutputUnit("inch")}
                  >
                    in
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={outputUnit === "cm" ? "default" : "outline"}
                    onClick={() => setOutputUnit("cm")}
                  >
                    cm
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">തുണി (Fabric)</Label>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={fabricMode === "open" ? "default" : "outline"}
                    onClick={() => setFabricMode("open")}
                  >
                    Open
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={fabricMode === "folded" ? "default" : "outline"}
                    onClick={() => setFabricMode("folded")}
                  >
                    Fold
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">വീതി (Width)</Label>
                <Input
                  type="number"
                  min={1}
                  value={materialWidth}
                  onChange={(e) => setMaterialWidth(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">നീളം (Length)</Label>
                <Input
                  type="number"
                  min={1}
                  value={materialLength}
                  onChange={(e) => setMaterialLength(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">ഗ്യാപ്പ് (Gap)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.05"
                  value={gap}
                  onChange={(e) => setGap(e.target.value)}
                />
              </div>
              <div className="flex flex-col justify-center gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs">Grid</Label>
                  <Switch checked={showGrid} onCheckedChange={setShowGrid} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs">1-Way</Label>
                  <Switch checked={oneWayPrint} onCheckedChange={setOneWayPrint} />
                </div>
              </div>
            </div>

            {/* Calculation Table */}
            {result.pieces.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
                ഈ മോഡലിൽ പാറ്റേൺ പീസുകൾ ചേർത്തിട്ടില്ല (No pattern pieces configured for this model).
              </p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">പീസ് (Piece)</th>
                        <th className="px-3 py-2">എണ്ണം (Qty)</th>
                        <th className="px-3 py-2">Net (W × L)</th>
                        <th className="px-3 py-2">Cut (W × L)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.pieces.map((p) => (
                        <tr key={p.pieceId} className="border-b last:border-0">
                          <td className="px-3 py-2 font-medium text-foreground">
                            {p.code} · {p.nameMl} ({p.nameEn})
                          </td>
                          <td className="px-3 py-2">{p.cutQuantity}</td>
                          <td className="px-3 py-2">
                            {p.netWidth != null ? formatCalculatedValue(p.netWidth) : "—"} ×{" "}
                            {p.netLength != null ? formatCalculatedValue(p.netLength) : "—"}{" "}
                            {outputUnit}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            {p.cutWidth != null ? formatCalculatedValue(p.cutWidth) : "—"} ×{" "}
                            {p.cutLength != null ? formatCalculatedValue(p.cutLength) : "—"}{" "}
                            {outputUnit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Combined Material Layout */}
                {layoutResult && layoutResult.sheets.length > 0 ? (
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      മെറ്റീരിയൽ ലേഔട്ട് (Combined Material Layout)
                    </h3>
                    {layoutResult.sheets.map((sheet) => {
                      const svg = generateLayoutSvg(sheet, {
                        showGrid,
                        includeDimensions: true,
                        diagramConfigs,
                      });
                      const downloadContent = generateLayoutSvg(sheet, {
                        showGrid,
                        includeDimensions: true,
                        actualSize: true,
                        diagramConfigs,
                      });
                      return (
                        <Card key={sheet.group} className="rounded-xl">
                          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                            <div className="space-y-0.5">
                              <CardTitle className="text-sm">
                                {sheet.labelMl} ({sheet.labelEn})
                              </CardTitle>
                              <p className="text-xs text-muted-foreground">
                                Used: {sheet.usedLength.toFixed(1)} {sheet.unit} · Remaining:{" "}
                                {sheet.remainingLength.toFixed(1)} {sheet.unit} · Utilization:{" "}
                                {sheet.utilizationPercent.toFixed(1)}% · Wastage:{" "}
                                {sheet.wastagePercent.toFixed(1)}%
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge variant={sheet.fitsAll ? "default" : "destructive"}>
                                {sheet.fitsAll
                                  ? "Fits"
                                  : `Overflow (${sheet.overflow.length})`}
                              </Badge>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  downloadSvg(
                                    downloadContent,
                                    `${data.bookingNumber}-layout-${sheet.group}.svg`,
                                  )
                                }
                              >
                                <Download className="mr-1.5 size-3.5" />
                                SVG
                              </Button>
                            </div>
                          </CardHeader>
                          <CardContent>
                            <div className="overflow-auto rounded-lg border bg-card p-2">
                              <img
                                src={svgToDataUri(svg)}
                                alt={`${sheet.labelEn} layout`}
                                className="mx-auto max-w-full"
                              />
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                ) : null}

                {/* Individual Piece Diagrams */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    ഓരോ പീസിന്റെയും ഡയഗ്രം (Individual Piece Diagrams)
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {result.pieces.map((p) => {
                      const svg = generatePieceSvg(p, {
                        showGrid,
                        includeDimensions: true,
                        diagramConfig: diagramConfigs[p.pieceId],
                      });
                      const downloadContent = generatePieceSvg(p, {
                        showGrid,
                        includeDimensions: true,
                        actualSize: true,
                        diagramConfig: diagramConfigs[p.pieceId],
                      });
                      return (
                        <Card key={p.pieceId} className="rounded-xl">
                          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                            <CardTitle className="truncate text-sm">
                              {p.code} · {p.nameMl}
                            </CardTitle>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                downloadSvg(downloadContent, `${data.bookingNumber}-${p.code}.svg`)
                              }
                            >
                              <Download className="mr-1 size-3.5" />
                              SVG
                            </Button>
                          </CardHeader>
                          <CardContent>
                            <img
                              src={svgToDataUri(svg)}
                              alt={`${p.nameEn} cutting diagram`}
                              className="mx-auto max-h-96 w-auto rounded-lg border bg-card"
                            />
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Expert Verify Drawing Gate */}
            {canVerify ? (
              <Card className="rounded-xl border-primary/40 bg-muted/30">
                <CardContent className="space-y-3 pt-4">
                  <div className="space-y-1">
                    <Label htmlFor="verify-drawing-note">
                      ഡ്രോയിംഗ് പരിശോധന കുറിപ്പ് (Verification Note — Optional)
                    </Label>
                    <Textarea
                      id="verify-drawing-note"
                      rows={2}
                      value={verifyNote}
                      onChange={(e) => setVerifyNote(e.target.value)}
                      placeholder="ഉദാ: അളവുകളും ലേഔട്ടും പരിശോധിച്ചു ശരിയാണ് (Checked measurements & layout)"
                    />
                  </div>
                  <Button
                    type="button"
                    className="w-full"
                    disabled={verifying}
                    onClick={() => void handleVerify()}
                  >
                    {verifying ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-2 size-4" />
                    )}
                    {data.cuttingVerifiedAt
                      ? "വീണ്ടും അംഗീകരിക്കുക (Re-verify Drawing)"
                      : "ഡ്രോയിംഗ് അംഗീകരിക്കുക (Verify Drawing)"}
                  </Button>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
