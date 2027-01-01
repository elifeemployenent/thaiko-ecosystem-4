import { ArrowDown, ArrowUp, Copy, History, Pencil, Plus, Trash2 } from "lucide-react";

import { useState } from "react";
import { CuttingPreviewPanel } from "@/components/garments/cutting-preview-panel";
import { DraftingRulesEditor } from "@/components/garments/drafting-rules-editor";
import type { MeasurementPoint } from "@/lib/garment-models";
import type { DraftingRule } from "@/lib/cutting/types";

import { Field, SectionCard } from "@/components/garments/field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { bi } from "@/lib/bilingual";
import {
  FABRIC_LAYERS,
  FABRIC_STRETCHES,
  DIAGRAM_SILHOUETTES,
  FIT_TYPES,
  FOLD_REQUIREMENTS,
  GRAINLINES,
  PIECE_TYPES,
  addPatternPiece,
  blankPatternPiece,
  removePatternPiece,
  reorderPatternPieces,
  updatePatternPiece,
  validatePatternPiece,
  type AllowanceUnit,
  type CuttingSettings,
  type FabricLayer,
  type FabricStretch,
  type FitType,
  type FoldRequirement,
  type Grainline,
  type PatternPiece,
  type PieceType,
} from "@/lib/cutting/types";

export function SmartCuttingStep({
  modelId,
  modelVersion,
  measurements,
  pieces,
  settings,
  rules,
  readOnly,
  onPiecesChange,
  onSettingsChange,
  onRulesChange,
  availableVersions,
  selectedVersion,
  loadingVersion = false,
  copyingVersion = false,
  onSelectVersion,
  onCopyVersionToCurrent,
}: {
  modelId: string;
  modelVersion: number;
  measurements: MeasurementPoint[];
  pieces: PatternPiece[];
  settings: CuttingSettings;
  rules: DraftingRule[];
  readOnly: boolean;
  onPiecesChange: (pieces: PatternPiece[]) => void;
  onSettingsChange: (settings: CuttingSettings) => void;
  onRulesChange: (rules: DraftingRule[]) => void;
  availableVersions?: number[];
  selectedVersion?: number;
  loadingVersion?: boolean;
  copyingVersion?: boolean;
  onSelectVersion?: (version: number) => void;
  onCopyVersionToCurrent?: (fromVersion: number) => void;
}) {
  const activeVersion = selectedVersion ?? modelVersion;
  const isViewingOldVersion = activeVersion !== modelVersion;
  const effectiveReadOnly = readOnly || isViewingOldVersion;
  const versionOptions = Array.from(
    new Set([modelVersion, ...(availableVersions ?? [])]),
  ).sort((a, b) => b - a);
  const [editing, setEditing] = useState<{ piece: PatternPiece; isNew: boolean } | null>(null);
  const [deleting, setDeleting] = useState<PatternPiece | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  
  

  function openNew() {
    setErrors([]);
    setEditing({
      isNew: true,
      piece: blankPatternPiece(modelId, () => crypto.randomUUID(), pieces.length, {
        seamAllowance: settings.defaultSeamAllowance,
        hemAllowance: settings.defaultHemAllowance,
        unit: settings.easeUnit,
      }),
    });
  }

  function openEdit(piece: PatternPiece) {
    setErrors([]);
    setEditing({ isNew: false, piece: { ...piece } });
  }

  function savePiece() {
    if (!editing) return;
    const otherCodes = pieces
      .filter((item) => item.id !== editing.piece.id)
      .map((item) => item.code);
    const issues = validatePatternPiece(editing.piece, otherCodes);
    if (issues.length > 0) {
      setErrors(issues.map((issue) => `${issue.ml} (${issue.en})`));
      return;
    }
    const normalized: PatternPiece = {
      ...editing.piece,
      code: editing.piece.code.trim().toUpperCase(),
      nameEn: editing.piece.nameEn.trim(),
      nameMl: editing.piece.nameMl.trim(),
    };
    onPiecesChange(
      editing.isNew ? addPatternPiece(pieces, normalized) : updatePatternPiece(pieces, normalized),
    );
    setEditing(null);
  }

  const setEase = (key: "bust" | "waist" | "hip" | "sleeve", value: string) => {
    const next = { ...settings.easeConfig };
    if (value.trim() === "") {
      delete next[key];
    } else {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) next[key] = parsed;
    }
    onSettingsChange({ ...settings, easeConfig: next });
  };

   return (
    <div className="space-y-4">
      {versionOptions.length > 1 && onSelectVersion ? (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <History className="size-4 text-muted-foreground" />
            <Label htmlFor="cutting-version-select" className="text-sm font-medium">
              {bi("കട്ടിംഗ് പതിപ്പ്", "Smart Cutting Version")}
            </Label>
            <Select
              value={String(activeVersion)}
              disabled={loadingVersion || copyingVersion}
              onValueChange={(value) => onSelectVersion(Number(value))}
            >
              <SelectTrigger id="cutting-version-select" className="h-9 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {versionOptions.map((ver) => (
                  <SelectItem key={ver} value={String(ver)}>
                    {ver === modelVersion
                      ? `v${ver} · ${bi("നിലവിലുള്ളത്", "Current")}`
                      : `v${ver} · ${bi("പഴയത് (കാണാൻ മാത്രം)", "Old · Read-only")}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isViewingOldVersion && !readOnly && onCopyVersionToCurrent ? (
            <Button
              type="button"
              size="sm"
              disabled={loadingVersion || copyingVersion}
              onClick={() => onCopyVersionToCurrent(activeVersion)}
            >
              <Copy className="size-4" />
              {copyingVersion
                ? bi("പകർത്തുന്നു...", "Copying...")
                : bi(
                    `v${activeVersion} → v${modelVersion} ലേക്ക് പകർത്തുക`,
                    `Copy v${activeVersion} to v${modelVersion}`,
                  )}
            </Button>
          ) : null}
        </div>
      ) : null}

      {isViewingOldVersion ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
          {bi(
            `നിങ്ങൾ പഴയ പതിപ്പ് (v${activeVersion}) കാണുകയാണ്. ഇത് മാറ്റാൻ കഴിയില്ല — തിരുത്താൻ നിലവിലുള്ള പതിപ്പിലേക്ക് (v${modelVersion}) പകർത്തുക.`,
            `You are viewing old version v${activeVersion} (read-only). Copy it to current version v${modelVersion} to edit or save changes.`,
          )}
        </p>
      ) : readOnly ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
          {bi(
            "പ്രസിദ്ധീകരിച്ച മോഡലിന്റെ കട്ടിംഗ് ക്രമീകരണങ്ങൾ മാറ്റാൻ അഡ്മിൻ അനുമതി ആവശ്യമാണ്.",
            "Only Admins and Super Admins can edit Smart Cutting Configuration on a published model.",
          )}
        </p>
      ) : null}

      <SectionCard
        title={bi("പാറ്റേൺ പീസുകൾ", "Pattern Pieces")}
        subtitle="ഓരോ മോഡലിനും ആവശ്യമായ പാറ്റേൺ കഷ്ണങ്ങൾ ചേർത്ത് ക്രമീകരിക്കുക · Add, edit and reorder pattern pieces"
      >
        {!effectiveReadOnly ? (
          <Button type="button" onClick={openNew}>
            <Plus className="size-4" /> {bi("പീസ് ചേർക്കുക", "Add Pattern Piece")}
          </Button>
        ) : null}

        {pieces.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            {bi(
              "ഇതുവരെ പാറ്റേൺ പീസുകൾ ചേർത്തിട്ടില്ല.",
              "No pattern pieces added yet.",
            )}
          </p>
        ) : (
          <ul className="space-y-2">
            {pieces.map((piece, index) => (
              <li
                key={piece.id}
                className="flex flex-col gap-3 rounded-xl border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">
                    {piece.nameMl} <span className="text-muted-foreground">· {piece.nameEn}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    <span className="font-mono font-medium text-foreground">{piece.code}</span>
                    {" · "}Qty {piece.cutQuantity}
                    {" · "}{FABRIC_LAYERS.find((l) => l.id === piece.fabricLayer)?.en}
                    {" · "}{FOLD_REQUIREMENTS.find((f) => f.id === piece.foldRequirement)?.en}
                    {" · "}{GRAINLINES.find((g) => g.id === piece.grainline)?.en}
                    {" · "}Seam {piece.seamAllowance} / Hem {piece.hemAllowance} {piece.allowanceUnit}
                  </p>
                </div>
               {!effectiveReadOnly ? (
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={index === 0}
                      aria-label="Move up"
                      onClick={() => onPiecesChange(reorderPatternPieces(pieces, index, index - 1))}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={index === pieces.length - 1}
                      aria-label="Move down"
                      onClick={() => onPiecesChange(reorderPatternPieces(pieces, index, index + 1))}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Edit piece"
                      onClick={() => openEdit(piece)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Delete piece"
                      onClick={() => setDeleting(piece)}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        title={bi("കട്ടിംഗ് സെറ്റിംഗ്സ്", "Cutting Settings")}
        subtitle="ഫിറ്റ്, തുണി, ഈസ്, സീം/ഹെം അലവൻസ്, ലൈനിംഗ് ക്രമീകരണങ്ങൾ"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={bi("ഫിറ്റ് തരം", "Fit Type")} htmlFor="cut-fit">
            <Select
              disabled={effectiveReadOnly}
              value={settings.fitType}
              onValueChange={(value) => onSettingsChange({ ...settings, fitType: value as FitType })}
            >
              <SelectTrigger id="cut-fit" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FIT_TYPES.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.ml} · {item.en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label={bi("തുണി തരം", "Fabric Type")} htmlFor="cut-fabric">
            <Input
              id="cut-fabric"
              disabled={effectiveReadOnly}
              className="h-11"
              value={settings.fabricType}
              onChange={(event) => onSettingsChange({ ...settings, fabricType: event.target.value })}
            />
          </Field>

          <Field label={bi("തുണിയുടെ വലിവ്", "Fabric Stretch")} htmlFor="cut-stretch">
            <Select
             disabled={effectiveReadOnly}
              value={settings.fabricStretch}
              onValueChange={(value) =>
                onSettingsChange({ ...settings, fabricStretch: value as FabricStretch })
              }
            >
              <SelectTrigger id="cut-stretch" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FABRIC_STRETCHES.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.ml} · {item.en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label={bi("യൂണിറ്റ്", "Unit")} htmlFor="cut-unit">
            <Select
              disabled={effectiveReadOnly}
              value={settings.easeUnit}
              onValueChange={(value) =>
                onSettingsChange({ ...settings, easeUnit: value as AllowanceUnit })
              }
            >
              <SelectTrigger id="cut-unit" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="inch">Inch (ഇഞ്ച്)</SelectItem>
                <SelectItem value="cm">CM (സെന്റീമീറ്റർ)</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field label={bi("സീം അലവൻസ്", "Default Seam Allowance")} htmlFor="cut-seam">
            <Input
              id="cut-seam"
             disabled={effectiveReadOnly}
              type="number"
              min={0}
              step="0.25"
              className="h-11"
              value={settings.defaultSeamAllowance}
              onChange={(event) =>
                onSettingsChange({
                  ...settings,
                  defaultSeamAllowance: Math.max(0, Number(event.target.value) || 0),
                })
              }
            />
          </Field>

          <Field label={bi("ഹെം അലവൻസ്", "Default Hem Allowance")} htmlFor="cut-hem">
            <Input
              id="cut-hem"
             disabled={effectiveReadOnly}
              type="number"
              min={0}
              step="0.25"
              className="h-11"
              value={settings.defaultHemAllowance}
              onChange={(event) =>
                onSettingsChange({
                  ...settings,
                  defaultHemAllowance: Math.max(0, Number(event.target.value) || 0),
                })
              }
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Field label={bi("മാറ് ഈസ്", "Bust Ease")} htmlFor="ease-bust">
            <Input
              id="ease-bust"
              disabled={effectiveReadOnly}
              type="number"
              step="0.25"
              className="h-11"
              value={settings.easeConfig.bust ?? ""}
              onChange={(event) => setEase("bust", event.target.value)}
            />
          </Field>
          <Field label={bi("അര ഈസ്", "Waist Ease")} htmlFor="ease-waist">
            <Input
              id="ease-waist"
             disabled={effectiveReadOnly}
              type="number"
              step="0.25"
              className="h-11"
              value={settings.easeConfig.waist ?? ""}
              onChange={(event) => setEase("waist", event.target.value)}
            />
          </Field>
          <Field label={bi("ഇടുപ്പ് ഈസ്", "Hip Ease")} htmlFor="ease-hip">
            <Input
              id="ease-hip"
              disabled={effectiveReadOnly}
              type="number"
              step="0.25"
              className="h-11"
              value={settings.easeConfig.hip ?? ""}
              onChange={(event) => setEase("hip", event.target.value)}
            />
          </Field>
          <Field label={bi("കൈ ഈസ്", "Sleeve Ease")} htmlFor="ease-sleeve">
            <Input
              id="ease-sleeve"
              disabled={effectiveReadOnly}
              type="number"
              step="0.25"
              className="h-11"
              value={settings.easeConfig.sleeve ?? ""}
              onChange={(event) => setEase("sleeve", event.target.value)}
            />
          </Field>
        </div>

        <div className="space-y-3 rounded-xl border bg-background p-3">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="cut-lining">{bi("ലൈനിംഗ് ആവശ്യമുണ്ട്", "Lining Required")}</Label>
            <Switch
              id="cut-lining"
              disabled={effectiveReadOnly}
              checked={settings.liningConfig.required}
              onCheckedChange={(required) =>
                onSettingsChange({
                  ...settings,
                  liningConfig: { ...settings.liningConfig, required },
                })
              }
            />
          </div>
          {settings.liningConfig.required ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={bi("ലൈനിംഗ് തരം", "Lining Type")} htmlFor="cut-lining-type">
                <Input
                  id="cut-lining-type"
                  disabled={effectiveReadOnly}
                  className="h-11"
                  value={settings.liningConfig.type}
                  onChange={(event) =>
                    onSettingsChange({
                      ...settings,
                      liningConfig: { ...settings.liningConfig, type: event.target.value },
                    })
                  }
                />
              </Field>
              <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <Label htmlFor="cut-lining-full">
                  {bi("മുഴുവൻ നീളം", "Full-length lining")}
                </Label>
                <Switch
                  id="cut-lining-full"
                  disabled={effectiveReadOnly}
                  checked={settings.liningConfig.fullLength}
                  onCheckedChange={(fullLength) =>
                    onSettingsChange({
                      ...settings,
                      liningConfig: { ...settings.liningConfig, fullLength },
                    })
                  }
                      

                />
              </div>
            </div>
          ) : null}
        </div>
      </SectionCard>
              <DraftingRulesEditor
        modelId={modelId}
        modelVersion={activeVersion}      // ലൈൻ 526: modelVersion -> activeVersion
        pieces={pieces}
        measurements={measurements}
        rules={rules}
        readOnly={effectiveReadOnly}      // ലൈൻ 530: readOnly -> effectiveReadOnly
        defaultUnit={settings.easeUnit}
        onRulesChange={onRulesChange}
      />

      <CuttingPreviewPanel
        measurements={measurements}
        pieces={pieces}
        settings={settings}
        rules={rules}
      />

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing?.isNew
                ? bi("പുതിയ പാറ്റേൺ പീസ്", "New Pattern Piece")
                : bi("പാറ്റേൺ പീസ് തിരുത്തുക", "Edit Pattern Piece")}
            </DialogTitle>
          </DialogHeader>
          {editing ? (
            <div className="space-y-3">
              {errors.length > 0 ? (
                <ul className="list-disc rounded-lg border border-destructive/40 bg-destructive/5 py-2 pl-6 pr-3 text-sm text-destructive">
                  {errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={bi("പീസ് കോഡ്", "Piece Code")} htmlFor="piece-code">
                  <Input
                    id="piece-code"
                    className="h-10 font-mono uppercase"
                    placeholder="FRT-BODY"
                    value={editing.piece.code}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, code: event.target.value },
                      })
                    }
                  />
                </Field>
                <Field label={bi("തരം", "Piece Type")} htmlFor="piece-type">
                  <Select
                    value={editing.piece.pieceType}
                    onValueChange={(value) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, pieceType: value as PieceType },
                      })
                    }
                  >
                    <SelectTrigger id="piece-type" className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PIECE_TYPES.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.ml} · {item.en}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={bi("മലയാളം പേര്", "Malayalam Name")} htmlFor="piece-ml">
                  <Input
                    id="piece-ml"
                    className="h-10"
                    value={editing.piece.nameMl}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, nameMl: event.target.value },
                      })
                    }
                  />
                </Field>
                <Field label={bi("ഇംഗ്ലീഷ് പേര്", "English Name")} htmlFor="piece-en">
                  <Input
                    id="piece-en"
                    className="h-10"
                    value={editing.piece.nameEn}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, nameEn: event.target.value },
                      })
                    }
                  />
                </Field>
                <Field label={bi("കട്ടിംഗ് എണ്ണം", "Cut Quantity")} htmlFor="piece-qty">
                  <Input
                    id="piece-qty"
                    type="number"
                    min={1}
                    className="h-10"
                    value={editing.piece.cutQuantity}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, cutQuantity: Number(event.target.value) },
                      })
                    }
                  />
                </Field>
                <Field label={bi("ഫാബ്രിക് ലെയർ", "Fabric Layer")} htmlFor="piece-layer">
                  <Select
                    value={editing.piece.fabricLayer}
                    onValueChange={(value) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, fabricLayer: value as FabricLayer },
                      })
                    }
                  >
                    <SelectTrigger id="piece-layer" className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FABRIC_LAYERS.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.ml} · {item.en}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={bi("മടക്ക് ആവശ്യകത", "Fold Requirement")} htmlFor="piece-fold">
                  <Select
                    value={editing.piece.foldRequirement}
                    onValueChange={(value) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, foldRequirement: value as FoldRequirement },
                      })
                    }
                  >
                    <SelectTrigger id="piece-fold" className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FOLD_REQUIREMENTS.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.ml} · {item.en}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={bi("ഗ്രെയ്ൻലൈൻ", "Grainline")} htmlFor="piece-grain">
                  <Select
                    value={editing.piece.grainline}
                    onValueChange={(value) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, grainline: value as Grainline },
                      })
                    }
                  >
                    <SelectTrigger id="piece-grain" className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {GRAINLINES.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.ml} · {item.en}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={bi("ഡയഗ്രം ആകൃതി", "Diagram Silhouette")} htmlFor="piece-silhouette">
                  <Select
                    value={editing.piece.diagramConfig.silhouette ?? "auto"}
                    onValueChange={(value) =>
                      setEditing({
                        ...editing,
                        piece: {
                          ...editing.piece,
                          diagramConfig: {
                            ...editing.piece.diagramConfig,
                            silhouette: value as (typeof DIAGRAM_SILHOUETTES)[number]["id"],
                          },
                        },
                      })
                    }
                  >
                    <SelectTrigger id="piece-silhouette" className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DIAGRAM_SILHOUETTES.map((option) => (
                        <SelectItem key={option.id} value={option.id}>
                          {option.ml} · {option.en}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={bi("സീം അലവൻസ്", "Seam Allowance")} htmlFor="piece-seam">
                  <Input
                    id="piece-seam"
                    type="number"
                    min={0}
                    step="0.25"
                    className="h-10"
                    value={editing.piece.seamAllowance}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, seamAllowance: Number(event.target.value) },
                      })
                    }
                  />
                </Field>
                <Field label={bi("ഹെം അലവൻസ്", "Hem Allowance")} htmlFor="piece-hem">
                  <Input
                    id="piece-hem"
                    type="number"
                    min={0}
                    step="0.25"
                    className="h-10"
                    value={editing.piece.hemAllowance}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        piece: { ...editing.piece, hemAllowance: Number(event.target.value) },
                      })
                    }
                  />
                </Field>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                  <Label htmlFor="piece-show-notches">{bi("നോട്ട്ചുകൾ കാണിക്കുക", "Show notches")}</Label>
                  <Switch
                    id="piece-show-notches"
                    checked={editing.piece.diagramConfig.showNotches ?? true}
                    onCheckedChange={(showNotches) =>
                      setEditing({
                        ...editing,
                        piece: {
                          ...editing.piece,
                          diagramConfig: { ...editing.piece.diagramConfig, showNotches },
                        },
                      })
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                  <Label htmlFor="piece-show-allowances">
                    {bi("അലവൻസ് ലേബലുകൾ കാണിക്കുക", "Show allowance labels")}
                  </Label>
                  <Switch
                    id="piece-show-allowances"
                    checked={editing.piece.diagramConfig.showAllowances ?? true}
                    onCheckedChange={(showAllowances) =>
                      setEditing({
                        ...editing,
                        piece: {
                          ...editing.piece,
                          diagramConfig: { ...editing.piece.diagramConfig, showAllowances },
                        },
                      })
                    }
                  />
                </div>
              </div>
              <Field label={bi("കുറിപ്പുകൾ", "Notes")} htmlFor="piece-notes">
                <Textarea
                  id="piece-notes"
                  rows={2}
                  value={editing.piece.notes}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      piece: { ...editing.piece, notes: event.target.value },
                    })
                  }
                />
              </Field>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              {bi("റദ്ദാക്കുക", "Cancel")}
            </Button>
            <Button type="button" onClick={savePiece}>
              {bi("സേവ് ചെയ്യുക", "Save Piece")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {bi("പാറ്റേൺ പീസ് ഒഴിവാക്കണോ?", "Delete pattern piece?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? `${deleting.nameMl} (${deleting.code})` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{bi("വേണ്ട", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) onPiecesChange(removePatternPiece(pieces, deleting.id));
                setDeleting(null);
              }}
            >
              {bi("ഒഴിവാക്കുക", "Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
