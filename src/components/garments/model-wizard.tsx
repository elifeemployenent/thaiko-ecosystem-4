import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Save, Send, Undo2, UploadCloud } from "lucide-react";
import { useEffect, useMemo, useState } from "react";


import { toast } from "sonner"; 

import { BasicInformationStep } from "@/components/garments/basic-information-step";
import { DesignDevelopmentStep } from "@/components/garments/design-development-step";
import { MeasurementConfigurationStep } from "@/components/garments/measurement-configuration-step";
import { PreviewPublishStep } from "@/components/garments/preview-publish-step";
import { ProductionConfigurationStep } from "@/components/garments/production-configuration-step";
import { StatusBadge } from "@/components/garments/status-badge";
import { SmartCuttingStep } from "@/components/garments/smart-cutting-step";
import {
  copySmartCuttingVersion,
  listSmartCuttingVersions,
  loadDraftingRules,
  loadSmartCutting,
  saveDraftingRules,
  saveSmartCutting,
} from "@/lib/cutting/store";

import {
  defaultCuttingSettings,
  type CuttingSettings,
  type DraftingRule,
  type PatternPiece,
} from "@/lib/cutting/types";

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
import { Textarea } from "@/components/ui/textarea";
import { bi } from "@/lib/bilingual";
import {
  publishIssues,
  publishModel,
  saveAsDraft,
  submitForApproval,
  versionLabel,
  type GarmentModel,
} from "@/lib/garment-models";
import { upsertGarmentModel, useGarmentModels } from "@/lib/garment-store";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, ml: "അടിസ്ഥാന വിവരങ്ങൾ", en: "Basic Information" },
  { id: 2, ml: "ഡിസൈൻ", en: "Design Development" },
  { id: 3, ml: "അളവുകൾ", en: "Measurements" },
  { id: 4, ml: "നിർമ്മാണം", en: "Production" },
  { id: 5, ml: "സ്മാർട്ട് കട്ടിംഗ്", en: "Smart Cutting" },
  { id: 6, ml: "പ്രിവ്യൂ", en: "Preview & Publish" },
] as const;


type StepId = (typeof STEPS)[number]["id"];

export function ModelWizard({
  initial,
  isNew,
  publisher,
  canPublish,
  canApprove = false,
}: {
  initial: GarmentModel;
  isNew: boolean;
  /** Name recorded in the version history when this person publishes. */
  publisher: string;
  canPublish: boolean;
  canApprove?: boolean;
}) {
  const navigate = useNavigate();
  const models = useGarmentModels();
  const [model, setModel] = useState(initial);
  const [step, setStep] = useState<StepId>(1);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");
   const [dirty, setDirty] = useState(false);
   const currentVersion = model.publishedVersion ?? 0;
  const [patternPieces, setPatternPieces] = useState<PatternPiece[]>([]);
  const [cuttingSettings, setCuttingSettings] = useState<CuttingSettings>(() =>
    defaultCuttingSettings(initial.id),
  );
  const [draftingRules, setDraftingRules] = useState<DraftingRule[]>([]);
  const [availableCuttingVersions, setAvailableCuttingVersions] = useState<number[]>([]);
  const [selectedCuttingVersion, setSelectedCuttingVersion] = useState<number>(
    initial.publishedVersion ?? 0,
  );
  const [loadingCuttingVersion, setLoadingCuttingVersion] = useState(false);
  const [copyingCuttingVersion, setCopyingCuttingVersion] = useState(false);

  const cuttingReadOnly = !canApprove && model.status === "published";

  useEffect(() => {
    if (isNew) return;
    let active = true;
    const version = initial.publishedVersion ?? 0;
    setSelectedCuttingVersion(version);
    void Promise.all([
      loadSmartCutting(initial.id, version),
      loadDraftingRules(initial.id, version),
      listSmartCuttingVersions(initial.id),
    ]).then(([cutRes, rulesRes, versionsRes]) => {
      if (!active) return;
      if (!cutRes.error) {
        setPatternPieces(cutRes.pieces);
        setCuttingSettings(cutRes.settings);
      }
      if (!rulesRes.error) {
        setDraftingRules(rulesRes.rules);
      }
      if (!versionsRes.error) {
        setAvailableCuttingVersions(versionsRes.versions);
      }
    });
    return () => {
      active = false;
    };
  }, [initial.id, initial.publishedVersion, isNew]);

  async function handleSelectCuttingVersion(version: number) {
    setSelectedCuttingVersion(version);
    setLoadingCuttingVersion(true);
    try {
      const [cutRes, rulesRes] = await Promise.all([
        loadSmartCutting(model.id, version),
        loadDraftingRules(model.id, version),
      ]);
      if (cutRes.error || rulesRes.error) {
        toast.error(cutRes.error ?? rulesRes.error ?? "Failed to load version");
        return;
      }
      setPatternPieces(cutRes.pieces);
      setCuttingSettings(cutRes.settings);
      setDraftingRules(rulesRes.rules);
    } finally {
      setLoadingCuttingVersion(false);
    }
  }

  async function handleCopyCuttingVersion(fromVersion: number) {
    setCopyingCuttingVersion(true);
    try {
      const res = await copySmartCuttingVersion(model.id, fromVersion, currentVersion);
      if (!res.ok) {
        toast.error(res.error ?? "Failed to copy Smart Cutting version");
        return;
      }
      setPatternPieces(res.pieces);
      setCuttingSettings(res.settings);
      setDraftingRules(res.rules);
      setSelectedCuttingVersion(currentVersion);
      setAvailableCuttingVersions((prev) =>
        Array.from(new Set([currentVersion, fromVersion, ...prev])).sort((a, b) => b - a),
      );
      toast.success(
        bi(
          `v${fromVersion}-ൽ നിന്ന് v${currentVersion}-ലേക്ക് പകർത്തി`,
          `Copied Smart Cutting from v${fromVersion} to v${currentVersion}`,
        ),
      );
    } finally {
      setCopyingCuttingVersion(false);
    }
  }

  const updateModel = (next: GarmentModel) => {
    setDirty(true);
    setModel(next);
  };

  useEffect(() => {
    if (!dirty || saving) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty, saving]);


  useBlocker({
    shouldBlockFn: () =>
      dirty &&
      !window.confirm(
        bi(
          "മാറ്റങ്ങൾ സേവ് ചെയ്തിട്ടില്ല. ഈ പേജ് വിടണോ?",
          "You have unsaved changes. Leave this page?",
        ),
      ),
    enableBeforeUnload: dirty,
  });

  
  const otherCodes = useMemo(
    () => models.filter((item) => item.id !== model.id).map((item) => item.code),
    [models, model.id],
  );
  const issues = publishIssues(model);
  const current = STEPS.find((item) => item.id === step) ?? STEPS[0];
  const previous = STEPS.find((item) => item.id === step - 1);
  const following = STEPS.find((item) => item.id === step + 1);
  const showApprovalControls = canApprove && model.status === "pending_approval";

  function goTo(next: StepId) {
    setStep(next);
    window.scrollTo({ top: 0 });
  }

   async function persist(next: GarmentModel, message: string) {
    if (saving) return;
    setSaving(true);
    const saved = await upsertGarmentModel(next);
    if (!saved) {
      setSaving(false);
      toast.error(
        bi(
          "ഡാറ്റാബേസിലേക്ക് സേവ് ചെയ്യാൻ കഴിഞ്ഞില്ല. ദയവായി വീണ്ടും ശ്രമിക്കുക",
          "Could not save changes to the database. Please try again",
        ),
      );
      return;
    }
        if (!cuttingReadOnly) {
      const version = next.publishedVersion ?? 0;
      const cutRes = await saveSmartCutting(next.id, version, patternPieces, cuttingSettings);
      if (!cutRes.ok) {
        setSaving(false);
        toast.error(
          bi(
            "കട്ടിംഗ് ക്രമീകരണങ്ങൾ സേവ് ചെയ്യാൻ കഴിഞ്ഞില്ല",
            "Could not save Smart Cutting settings",
          ),
        );
        return;
      }
      const rulesRes = await saveDraftingRules(next.id, version, draftingRules);
      if (!rulesRes.ok) {
        setSaving(false);
        toast.error(
          bi(
            "ഡ്രാഫ്റ്റിംഗ് റൂളുകൾ സേവ് ചെയ്യാൻ കഴിഞ്ഞില്ല",
            "Could not save drafting rules",
          ),
        );
        return;
      }
    }

    setSaving(false);
    setDirty(false);
    toast.success(message);
    await navigate({ to: "/models" });
  }

  

  

  const now = () => new Date().toISOString();

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <Button asChild variant="outline" size="icon" className="shrink-0">
          <Link to="/models" aria-label={bi("മോഡലുകളിലേക്ക് മടങ്ങുക", "Back to Garment Models")}>
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-foreground md:text-3xl">
            {isNew ? bi("പുതിയ മോഡൽ", "New Garment Model") : bi("മോഡൽ തിരുത്തുക", "Edit Garment Model")}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{model.code}</span>
            <span>{versionLabel(model)}</span>
            <StatusBadge status={model.status} />
          </div>
        </div>
      </div>

      {model.returnReason && model.status === "draft" ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-foreground">
          <p className="font-semibold">
            {bi("ഡ്രാഫ്റ്റിലേക്ക് മടക്കിയതിന്റെ കാരണം", "Returned to draft reason")}:
          </p>
          <p className="mt-1 text-muted-foreground">{model.returnReason}</p>
        </div>
      ) : null}

      {showApprovalControls ? (
        <div className="flex flex-col gap-2 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-foreground">
            {bi(
              "ഈ മോഡൽ നിങ്ങളുടെ അനുമതിക്കായി കാത്തിരിക്കുന്നു",
              "This model is pending your approval",
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setReturnOpen(true)}
            >
              <Undo2 className="size-4" /> {bi("ഡ്രാഫ്റ്റിലേക്ക് മടക്കുക", "Return to Draft")}
            </Button>
            <Button
              type="button"
              disabled={saving || issues.length > 0}
              onClick={() =>
                void persist(
                  publishModel(model, now(), publisher, note || "Approved and published"),
                  bi("അനുമതി നൽകി പ്രസിദ്ധീകരിച്ചു", "Approved and published"),
                )
              }
            >
              <Check className="size-4" /> {bi("അനുമതി നൽകി പ്രസിദ്ധീകരിക്കുക", "Approve & Publish")}
            </Button>
          </div>
        </div>
      ) : null}

      <nav aria-label="Steps">
               <ol className="grid grid-cols-6 gap-1.5">
          {STEPS.map((item) => {
            const active = item.id === step;
            const complete = item.id === 6 ? issues.length === 0 : !issues.some((issue) => issue.step === item.id);

            return (
              <li key={item.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => goTo(item.id)}
                  aria-current={active ? "step" : undefined}
                  aria-label={`${item.id}. ${item.en}`}
                  className={cn(
                    "flex w-full flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:bg-accent",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full text-sm font-semibold",
                      active ? "bg-primary-foreground text-primary" : "bg-muted text-foreground",
                    )}
                  >
                    {complete && !active ? <Check className="size-4" /> : item.id}
                  </span>
                  <span className="hidden w-full truncate text-xs font-medium sm:block">{item.ml}</span>
                  <span className="hidden w-full truncate text-[0.7rem] opacity-75 md:block">{item.en}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-sm font-semibold text-foreground sm:hidden">
         {current.id}/{STEPS.length} · {current.ml} ({current.en})

        </p>
      </nav>

      {step === 1 ? <BasicInformationStep model={model} onChange={updateModel} otherCodes={otherCodes} /> : null}
      {step === 2 ? <DesignDevelopmentStep model={model} onChange={updateModel} /> : null}
      {step === 3 ? <MeasurementConfigurationStep model={model} onChange={updateModel} /> : null}
      {step === 4 ? <ProductionConfigurationStep model={model} onChange={updateModel} /> : null}
               {step === 5 ? (
        <SmartCuttingStep
          modelId={model.id}
          modelVersion={currentVersion}
          measurements={model.measurements}
          pieces={patternPieces}
          settings={cuttingSettings}
          rules={draftingRules}
          readOnly={cuttingReadOnly}
          availableVersions={availableCuttingVersions}
          selectedVersion={selectedCuttingVersion}
          loadingVersion={loadingCuttingVersion}
          copyingVersion={copyingCuttingVersion}
          onSelectVersion={(ver) => {
            void handleSelectCuttingVersion(ver);
          }}
          onCopyVersionToCurrent={(fromVer) => {
            void handleCopyCuttingVersion(fromVer);
          }}
          onPiecesChange={(next) => {
            setDirty(true);
            setPatternPieces(next);
          }}
          onSettingsChange={(next) => {
            setDirty(true);
            setCuttingSettings(next);
          }}
          onRulesChange={(next) => {
            setDirty(true);
            setDraftingRules(next);
          }}
        />
      ) : null}


{step === 6 ? (
  <PreviewPublishStep
    model={model}
    issues={issues}
    canPublish={canPublish}
    note={note}
    onNoteChange={(value) => {
      setNote(value);
      setDirty(true);
    }}
    onGoToStep={goTo}
  />
) : null}


      <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={!previous || saving}
          onClick={() => previous && goTo(previous.id)}
        >
          <ArrowLeft className="size-4" /> {bi("പിന്നോട്ട്", "Back")}
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void persist(saveAsDraft(model, now()), bi("ഡ്രാഫ്റ്റ് സേവ് ചെയ്തു", "Draft saved"))
            }
          >
            <Save className="size-4" /> {bi("ഡ്രാഫ്റ്റായി സേവ് ചെയ്യുക", "Save as Draft")}
          </Button>
          {following ? (
            <Button type="button" disabled={saving} onClick={() => goTo(following.id)}>
              {bi("അടുത്തത്", "Next")} <ArrowRight className="size-4" />
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant={canPublish ? "outline" : "default"}
                disabled={saving || issues.length > 0}
                onClick={() =>
                  void persist(
                    submitForApproval(model, now()),
                    bi("അനുമതിക്ക് അയച്ചു", "Sent for approval"),
                  )
                }
              >
                <Send className="size-4" /> {bi("അനുമതിക്ക് അയക്കുക", "Submit for Approval")}
              </Button>
              {canPublish ? (
                <Button
                  type="button"
                  disabled={saving || issues.length > 0}
                  onClick={() =>
                    void persist(
                      publishModel(model, now(), publisher, note),
                      bi("മോഡൽ പ്രസിദ്ധീകരിച്ചു", "Model published"),
                    )
                  }
                >
                  <UploadCloud className="size-4" /> {bi("പ്രസിദ്ധീകരിക്കുക", "Publish")}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>

      <AlertDialog open={returnOpen} onOpenChange={setReturnOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {bi("ഡ്രാഫ്റ്റിലേക്ക് മടക്കണോ?", "Return model to draft?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bi(
                "വേണമെങ്കിൽ കാരണം രേഖപ്പെടുത്താം.",
                "Optionally add a note explaining what should be changed.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            rows={3}
            value={returnReason}
            onChange={(event) => setReturnReason(event.target.value)}
            placeholder="കാരണം (Optional reason)"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>{bi("വേണ്ട", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              onClick={() => {
                setReturnOpen(false);
                void persist(
                  saveAsDraft(model, now(), returnReason),
                  bi("ഡ്രാഫ്റ്റിലേക്ക് മടക്കി", "Returned to draft"),
                );
              }}
            >
              {bi("മടക്കുക", "Return")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
