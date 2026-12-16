// The shapes of the API answers the pages read. Only the fields the pages use are listed.

export const DECISIONS = ["Stop", "Switch", "Reduce", "Ask", "Keep"] as const;
export type Decision = (typeof DECISIONS)[number];

export const MEANING: Record<Decision, string> = {
  Stop: "None of it is used by 31 Jan: cancel the line.",
  Switch: "Not needed, but a part that runs short can be ordered on the line instead.",
  Reduce: "Only part of it is used: cut the line to that.",
  Ask: "Not all used, but the line can no longer simply be changed: ask the supplier.",
  Keep: "Every unit still to come is used.",
};

export const COLOUR: Record<Decision, string> = {
  Keep: "var(--keep)", Reduce: "var(--reduce)", Switch: "var(--switch)", Stop: "var(--stop)", Ask: "var(--ask)",
};

export interface Line {
  purchaseOrderId: string;
  purchaseOrderLineId: string;
  supplierId: string;
  supplier: string;
  productId: string;
  name: string;
  decision: Decision;
  openQty: number;
  keepQty: number;
  usedQty: number;
  openValue: number;
  unneededValue: number;
  switchQty: number;
  switchName: string;
  noticeDays: number;
  worstArrival: string;
  requestedDelivery: string;
  requestShipDate: string;
  reason: string;
}

export interface Week { weekStart: string; needed: number; receipts: number; shortUnits: number; endStock: number }

export interface Part {
  productId: string;
  name: string;
  needed: number;
  usableToday: number;
  inboundInTransit: number;
  inboundOnOrder: number;
  inboundVsNeed: number | null;
  firstShort: string | null;
  shortUnits: number;
  shortBeforeSubstitutes: number;
  substitutedUnits: number;
  unusedInbound: number;
  wasteUnits: number;
  weeks: Week[];
}

export interface SupplierRow { supplierId: string; supplier: string; lines: number; openValue: number; unneededValue: number }

export interface Substitute {
  basket: string;
  productId: string;
  substituteId: string;
  name: string;
  substitute: string;
  from: string;
  to: string;
  partUnits: number;
  substituteUnits: number;
  savedValue: number;
  lots: { expires: string }[];
}

export interface ShortageWeek { part: string; neededBy: string; units: number; covered: number; atRisk: number; uncovered: number }

export interface Review {
  asOf: string;
  horizon: string;
  summary: {
    decisions: Partial<Record<Decision, number>>;
    valueByDecision: Record<Decision, number>;
    stopValue: number;
    uncoveredUnits: number;
    atRiskUnits: number;
    substitutes: { savedValue: number; byPart: Record<string, { covered: number; shortBefore: number }> };
    shortages: ShortageWeek[];
  };
  lines: Line[];
  parts: Part[];
  suppliers: SupplierRow[];
  substitutes: Substitute[];
}

export interface NoticeGroup { noticeDays: number; shipments: number; onTime: number; onTimeRate: number; worstDaysLate: number }
export interface NoticeSupplier {
  supplierId: string;
  supplier: string;
  noticeNeeded: number | null;
  onTimeRate: number;
  shipments: number;
  byNotice: NoticeGroup[];
}
export interface Notice {
  rule: { target: number; minShipments: number; cap: number };
  suppliers: NoticeSupplier[];
  shortages: { name: string; neededBy: string; units: number; orderBy: { supplierId: string; orderBy: string; tooLate: boolean }[] }[];
}

export interface Issue {
  uid: string;
  status: string;
  severity: number;
  urgency: number;
  description: string;
  impactedObjectType: string;
  impactedObjectId: string;
  resolutionNote?: string;
}

/** One way a call can end, priced by SCO's issue analysis (an ActionScenario). */
export interface CallOption {
  optionNumber: string;
  optionName: string;
  description: string;
  supportingData: string;
  /** Dollars of the call's lines still on order and not used by 31 Jan after this option. */
  costImpact: number;
  /** Days left before the first line to change ships. */
  timeImpact: number;
  feasibility: number;
  recommended: boolean;
}
export interface CallAnalysis { run: number; status: string; rootCause: string; impact: string; recommendation: string; workflowTask: string; options: CallOption[] }
export interface CallChange { objectType: string; objectId: string; field: string; before: string; after: string; reason: string }
export interface CallDecision { option: string; optionName: string; by: string; at: string; comment: string; reverted: boolean; changes: CallChange[] }
/** GET /calls: an SCO Issue with SCO's latest analysis of it and the decision taken. */
export interface Call extends Issue { resolutionType?: string; analysis: CallAnalysis | null; decision: CallDecision | null }
/** GET /ubl: an OASIS UBL 2.1 document sent to a supplier (out) or received from one (in). */
export interface UBLDoc {
  id: number; direction: "in" | "out"; docType: string; docId: string; supplierId: string; supplier: string;
  purchaseOrderId: string; issueUid: string; status: string; note: string; channel: string; createdAt: string;
  /** For a received document: how many of its changes to SCO are still in place. */
  changes: number;
}

export interface KpiDef {
  label: string;
  description: string;
  watchingThreshold: number | string;
  warningThreshold: number | string;
  deepseeKpiSpec?: { valueType?: string };
}
export interface KpiValue { label: string; value: number; details?: { rawValue: number | string; baseValue: number | string } }
