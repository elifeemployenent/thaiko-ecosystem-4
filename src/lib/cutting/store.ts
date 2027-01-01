import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  defaultCuttingSettings,
  type AllowanceUnit,
  type CuttingSettings,
  type DraftingRule,
  type FabricLayer,
  type FabricStretch,
  type FitType,
  type FoldRequirement,
  type Grainline,
  type DiagramSilhouette,
  type PatternDiagramConfig,
  type PatternPiece,
  type PieceType,
} from "./types";

type PieceRow = Pick<
  Database["public"]["Tables"]["garment_pattern_pieces"]["Row"],
  | "id"
  | "model_id"
  | "code"
  | "name_en"
  | "name_ml"
  | "piece_type"
  | "cut_quantity"
  | "fabric_layer"
  | "fold_requirement"
  | "grainline"
  | "seam_allowance"
  | "hem_allowance"
  | "allowance_unit"
  | "drafting_rule_ref"
  | "diagram_config"
  | "notes"
  | "sort_order"
>;
type DraftingRuleRow = Pick<
  Database["public"]["Tables"]["garment_drafting_rules"]["Row"],
  | "id"
  | "model_id"
  | "model_version"
  | "piece_id"
  | "rule_key"
  | "name_en"
  | "name_ml"
  | "target_dimension"
  | "formula_expression"
  | "measurement_refs"
  | "derived_refs"
  | "unit"
  | "description_en"
  | "description_ml"
  | "sort_order"
  | "is_enabled"
>;

type SettingsRow = Pick<
  Database["public"]["Tables"]["garment_cutting_settings"]["Row"],
  | "model_id"
  | "fit_type"
  | "fabric_type"
  | "fabric_stretch"
  | "ease_unit"
  | "ease_config"
  | "front_back_distribution"
  | "shoulder_adjustment"
  | "armhole_adjustment"
  | "default_seam_allowance"
  | "default_hem_allowance"
  | "lining_config"
>;

function jsonObject(value: Json): Record<string, Json | undefined> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function toJsonObject(value: object): NonNullable<Json> {
  const result: Record<string, Json | undefined> = {};
  for (const [key, child] of Object.entries(value)) {
    if (child !== undefined) result[key] = toJsonValue(child);
  }
  return result;
}

function rowToDiagramConfig(value: Json): PatternDiagramConfig {
  const stored = jsonObject(value);
  if (!stored) return {};

  const config: PatternDiagramConfig = {};
  const silhouette = stored["silhouette"];
  if (
    silhouette === "auto" ||
    silhouette === "rectangle" ||
    silhouette === "bodice" ||
    silhouette === "sleeve" ||
    silhouette === "bottom"
  ) {
    config.silhouette = silhouette as DiagramSilhouette;
  }
  const showNotches = stored["showNotches"];
  if (typeof showNotches === "boolean") config.showNotches = showNotches;
  const showAllowances = stored["showAllowances"];
  if (typeof showAllowances === "boolean") config.showAllowances = showAllowances;
  return config;
}

function toJsonValue(value: unknown): Json {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(toJsonValue);
  if (typeof value === "object") return toJsonObject(value);
  return null;
}

function rowToRule(row: DraftingRuleRow): DraftingRule {
  return {
    id: row.id,
    modelId: row.model_id,
    modelVersion: row.model_version,
    pieceId: row.piece_id,
    ruleKey: row.rule_key,
    nameEn: row.name_en,
    nameMl: row.name_ml,
    targetDimension: row.target_dimension,
    expression: row.formula_expression,
    measurementRefs: row.measurement_refs ?? [],
    derivedRefs: row.derived_refs ?? [],
    unit: row.unit as AllowanceUnit,
    descriptionEn: row.description_en ?? "",
    descriptionMl: row.description_ml ?? "",
    sortOrder: row.sort_order,
    isEnabled: row.is_enabled,
  };
}

export async function loadDraftingRules(
  modelId: string,
  modelVersion: number,
): Promise<{ rules: DraftingRule[]; error: string | null }> {
  const { data, error } = await supabase
    .from("garment_drafting_rules")
    .select(
      "id, model_id, model_version, piece_id, rule_key, name_en, name_ml, target_dimension, formula_expression, measurement_refs, derived_refs, unit, description_en, description_ml, sort_order, is_enabled",
    )
    .eq("model_id", modelId)
    .eq("model_version", modelVersion)
    .order("sort_order", { ascending: true });

  if (error) {
    return { rules: [], error: error.message };
  }

  return {
    rules: (data ?? []).map(rowToRule),
    error: null,
  };
}

export async function saveDraftingRules(
  modelId: string,
  modelVersion: number,
  rules: readonly DraftingRule[],
): Promise<{ ok: boolean; error?: string }> {
  if (rules.length > 0) {
    const rows = rules.map((rule, index) => ({
      id: rule.id,
      model_id: modelId,
      model_version: modelVersion,
      piece_id: rule.pieceId,
      rule_key: rule.ruleKey.trim().toUpperCase(),
      name_en: rule.nameEn.trim(),
      name_ml: rule.nameMl.trim(),
      target_dimension: rule.targetDimension.trim(),
      formula_expression: rule.expression.trim(),
      measurement_refs: rule.measurementRefs,
      derived_refs: rule.derivedRefs,
      unit: rule.unit,
      description_en: rule.descriptionEn.trim(),
      description_ml: rule.descriptionMl.trim(),
      sort_order: index,
      is_enabled: rule.isEnabled,
    }));

    const { error: upsertError } = await supabase.from("garment_drafting_rules").upsert(rows, {
      onConflict: "id",
    });
    if (upsertError) return { ok: false, error: upsertError.message };
  }

  // Delete only rows that were removed from the list
  const keepIds = rules.map((r) => r.id);
  const deleteQuery = supabase
    .from("garment_drafting_rules")
    .delete()
    .eq("model_id", modelId)
    .eq("model_version", modelVersion);

  const { error: deleteError } =
    keepIds.length > 0
      ? await deleteQuery.not("id", "in", `(${keepIds.join(",")})`)
      : await deleteQuery;

  if (deleteError) return { ok: false, error: deleteError.message };
  return { ok: true };
}

function rowToPiece(row: PieceRow): PatternPiece {
  const base: PatternPiece = {
    id: row.id,
    modelId: row.model_id,
    code: row.code,
    nameEn: row.name_en,
    nameMl: row.name_ml,
    pieceType: row.piece_type as PieceType,
    cutQuantity: row.cut_quantity,
    fabricLayer: row.fabric_layer as FabricLayer,
    foldRequirement: row.fold_requirement as FoldRequirement,
    grainline: row.grainline as Grainline,
    seamAllowance: Number(row.seam_allowance),
    hemAllowance: Number(row.hem_allowance),
    allowanceUnit: row.allowance_unit as AllowanceUnit,
    diagramConfig: rowToDiagramConfig(row.diagram_config),
    notes: row.notes ?? "",
    sortOrder: row.sort_order,
  };
  if (row.drafting_rule_ref) base.draftingRuleRef = row.drafting_rule_ref;
  return base;
}

function rowToSettings(row: SettingsRow): CuttingSettings {
  const easeConfig = jsonObject(row.ease_config) ?? {};
  const distribution = jsonObject(row.front_back_distribution) ?? {};
  const lining = jsonObject(row.lining_config) ?? {};

  return {
    modelId: row.model_id,
    fitType: row.fit_type as FitType,
    fabricType: row.fabric_type ?? "",
    fabricStretch: row.fabric_stretch as FabricStretch,
    easeUnit: row.ease_unit as AllowanceUnit,
    easeConfig: {
      ...(typeof easeConfig["bust"] === "number" ? { bust: easeConfig["bust"] } : {}),
      ...(typeof easeConfig["waist"] === "number" ? { waist: easeConfig["waist"] } : {}),
      ...(typeof easeConfig["hip"] === "number" ? { hip: easeConfig["hip"] } : {}),
      ...(typeof easeConfig["sleeve"] === "number" ? { sleeve: easeConfig["sleeve"] } : {}),
    },
    frontBackDistribution: {
      ...(typeof distribution["frontShare"] === "number"
        ? { frontShare: distribution["frontShare"] }
        : {}),
      ...(typeof distribution["backShare"] === "number"
        ? { backShare: distribution["backShare"] }
        : {}),
    },
    shoulderAdjustment: Number(row.shoulder_adjustment ?? 0),
    armholeAdjustment: Number(row.armhole_adjustment ?? 0),
    defaultSeamAllowance: Number(row.default_seam_allowance ?? 0.5),
    defaultHemAllowance: Number(row.default_hem_allowance ?? 1.0),
    liningConfig: {
      required: typeof lining["required"] === "boolean" ? lining["required"] : false,
      type: typeof lining["type"] === "string" ? lining["type"] : "",
      fullLength: typeof lining["fullLength"] === "boolean" ? lining["fullLength"] : true,
      notes: typeof lining["notes"] === "string" ? lining["notes"] : "",
    },
  };
}

export async function loadSmartCutting(
  modelId: string,
  modelVersion: number,
): Promise<{ pieces: PatternPiece[]; settings: CuttingSettings; error: string | null }> {
  const [piecesRes, settingsRes] = await Promise.all([
    supabase
      .from("garment_pattern_pieces")
      .select(
        "id, model_id, model_version, code, name_en, name_ml, piece_type, cut_quantity, fabric_layer, fold_requirement, grainline, seam_allowance, hem_allowance, allowance_unit, drafting_rule_ref, diagram_config, notes, sort_order",
      )
      .eq("model_id", modelId)
      .eq("model_version", modelVersion)
      .order("sort_order", { ascending: true }),
    supabase
      .from("garment_cutting_settings")
      .select(
        "model_id, model_version, fit_type, fabric_type, fabric_stretch, ease_unit, ease_config, front_back_distribution, shoulder_adjustment, armhole_adjustment, default_seam_allowance, default_hem_allowance, lining_config",
      )
      .eq("model_id", modelId)
      .eq("model_version", modelVersion)
      .maybeSingle(),
  ]);

  if (piecesRes.error || settingsRes.error) {
    return {
      pieces: [],
      settings: defaultCuttingSettings(modelId),
      error: piecesRes.error?.message ?? settingsRes.error?.message ?? "Failed to load",
    };
  }

  return {
    pieces: (piecesRes.data ?? []).map(rowToPiece),
    settings: settingsRes.data
      ? rowToSettings(settingsRes.data)
      : defaultCuttingSettings(modelId),
    error: null,
  };
}

export async function saveSmartCutting(
  modelId: string,
  modelVersion: number,
  pieces: readonly PatternPiece[],
  settings: CuttingSettings,
): Promise<{ ok: boolean; error?: string }> {
  const settingsPayload = {
    model_id: modelId,
    model_version: modelVersion,
    fit_type: settings.fitType,
    fabric_type: settings.fabricType.trim(),
    fabric_stretch: settings.fabricStretch,
    ease_unit: settings.easeUnit,
    ease_config: toJsonObject(settings.easeConfig),
    front_back_distribution: toJsonObject(settings.frontBackDistribution),
    shoulder_adjustment: settings.shoulderAdjustment,
    armhole_adjustment: settings.armholeAdjustment,
    default_seam_allowance: settings.defaultSeamAllowance,
    default_hem_allowance: settings.defaultHemAllowance,
    lining_config: toJsonObject(settings.liningConfig),
  };

  const { error: settingsError } = await supabase
    .from("garment_cutting_settings")
    .upsert(settingsPayload, {
      onConflict: "model_id,model_version",
    });
  if (settingsError) return { ok: false, error: settingsError.message };

  if (pieces.length > 0) {
    const rows = pieces.map((piece, index) => ({
      id: piece.id,
      model_id: modelId,
      model_version: modelVersion,
      code: piece.code.trim().toUpperCase(),
      name_en: piece.nameEn.trim(),
      name_ml: piece.nameMl.trim(),
      piece_type: piece.pieceType,
      cut_quantity: piece.cutQuantity,
      fabric_layer: piece.fabricLayer,
      fold_requirement: piece.foldRequirement,
      grainline: piece.grainline,
      seam_allowance: piece.seamAllowance,
      hem_allowance: piece.hemAllowance,
      allowance_unit: piece.allowanceUnit,
      drafting_rule_ref: piece.draftingRuleRef ?? null,
      diagram_config: toJsonObject(piece.diagramConfig),
      notes: piece.notes.trim(),
      sort_order: index,
    }));

    const { error: upsertError } = await supabase
      .from("garment_pattern_pieces")
      .upsert(rows, { onConflict: "id" });
    if (upsertError) return { ok: false, error: upsertError.message };
  }

  const keepPieceIds = pieces.map((piece) => piece.id);
  const deletePiecesQuery = supabase
    .from("garment_pattern_pieces")
    .delete()
    .eq("model_id", modelId)
    .eq("model_version", modelVersion);

  const { error: deletePiecesError } =
    keepPieceIds.length > 0
      ? await deletePiecesQuery.not("id", "in", `(${keepPieceIds.join(",")})`)
      : await deletePiecesQuery;

  if (deletePiecesError) return { ok: false, error: deletePiecesError.message };
  return { ok: true };
}
export async function listSmartCuttingVersions(
  modelId: string,
): Promise<{ versions: number[]; error: string | null }> {
  const [settingsRes, piecesRes, rulesRes] = await Promise.all([
    supabase
      .from("garment_cutting_settings")
      .select("model_version")
      .eq("model_id", modelId),
    supabase
      .from("garment_pattern_pieces")
      .select("model_version")
      .eq("model_id", modelId),
    supabase
      .from("garment_drafting_rules")
      .select("model_version")
      .eq("model_id", modelId),
  ]);

  const error =
    settingsRes.error?.message ??
    piecesRes.error?.message ??
    rulesRes.error?.message ??
    null;

  if (error) return { versions: [], error };

  const set = new Set<number>();
  for (const row of settingsRes.data ?? []) set.add(row.model_version);
  for (const row of piecesRes.data ?? []) set.add(row.model_version);
  for (const row of rulesRes.data ?? []) set.add(row.model_version);

  return {
    versions: Array.from(set).sort((a, b) => b - a),
    error: null,
  };
}

export async function copySmartCuttingVersion(
  modelId: string,
  fromVersion: number,
  toVersion: number,
): Promise<{
  ok: boolean;
  pieces: PatternPiece[];
  settings: CuttingSettings;
  rules: DraftingRule[];
  error?: string;
}> {
  const [cutRes, rulesRes] = await Promise.all([
    loadSmartCutting(modelId, fromVersion),
    loadDraftingRules(modelId, fromVersion),
  ]);

  if (cutRes.error || rulesRes.error) {
    return {
      ok: false,
      pieces: [],
      settings: defaultCuttingSettings(modelId),
      rules: [],
      error: cutRes.error ?? rulesRes.error ?? "Failed to load source version",
    };
  }

  // പഴയ പതിപ്പിലെ ID-കൾ മാറ്റി പുതിയ ID-കൾ നൽകുന്നു
  const pieceIdMap = new Map<string, string>();
  const clonedPieces: PatternPiece[] = cutRes.pieces.map((piece) => {
    const newId = crypto.randomUUID();
    pieceIdMap.set(piece.id, newId);
    return { ...piece, id: newId };
  });

  const clonedRules: DraftingRule[] = rulesRes.rules.map((rule) => ({
    ...rule,
    id: crypto.randomUUID(),
    modelVersion: toVersion,
    pieceId: pieceIdMap.get(rule.pieceId) ?? rule.pieceId,
  }));

  const saveCutRes = await saveSmartCutting(
    modelId,
    toVersion,
    clonedPieces,
    cutRes.settings,
  );
  if (!saveCutRes.ok) {
    return {
      ok: false,
      pieces: [],
      settings: defaultCuttingSettings(modelId),
      rules: [],
      ...(saveCutRes.error ? { error: saveCutRes.error } : {}),
    };
  }

  const saveRulesRes = await saveDraftingRules(modelId, toVersion, clonedRules);
  if (!saveRulesRes.ok) {
    return {
      ok: false,
      pieces: [],
      settings: defaultCuttingSettings(modelId),
      rules: [],
      ...(saveRulesRes.error ? { error: saveRulesRes.error } : {}),
    };
  }

  return {
    ok: true,
    pieces: clonedPieces,
    settings: cutRes.settings,
    rules: clonedRules,
  };
}
