import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, RefreshCw, Ruler, Scissors } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { canViewExpertDashboard } from "@/lib/roles";
import {
  acceptExpertBooking,
  assignTailor,
  completeExpertMeasurement,
  getExpertBookingOptions,
  listExpertBookings,
  listPanchayathStaff,
} from "@/lib/stitching/stitching.functions";
import {
  COLLECTION_METHOD_LABELS,
  STITCHING_STATUS_LABELS,
  type CollectionMethod,
  type ExpertBookingOptions,
  type PanchayathStaffOption,
  type StitchingBookingView,
  type StitchingStatus,
} from "@/lib/stitching/types";

export const Route = createFileRoute("/_authenticated/expert/stitching")({
  head: () => ({
    meta: [
      { title: "അളവെടുപ്പ് ചുമതലകൾ (Measurement Tasks) | THAIKO" },
      {
        name: "description",
        content: "Accept assigned measurement requests, record measurements, and assign same-panchayath tailors.",
      },
      { property: "og:title", content: "THAIKO – Measurement Expert Dashboard" },
      {
        property: "og:description",
        content: "Manage panchayath-level stitching measurement assignments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExpertStitchingPage,
});

function statusLabel(status: string) {
  const entry = STITCHING_STATUS_LABELS[status as StitchingStatus];
  return entry ? `${entry.ml} (${entry.en})` : status;
}

function methodLabel(method: string | null) {
  if (!method) return "—";
  const entry = COLLECTION_METHOD_LABELS[method as CollectionMethod];
  return entry ? `${entry.ml} (${entry.en})` : method;
}

function ExpertStitchingPage() {
  const { me } = Route.useRouteContext();
  const allowed = canViewExpertDashboard(me.roles);

  const listFn = useServerFn(listExpertBookings);
  const acceptFn = useServerFn(acceptExpertBooking);
  const optionsFn = useServerFn(getExpertBookingOptions);
  const completeFn = useServerFn(completeExpertMeasurement);
  const staffFn = useServerFn(listPanchayathStaff);
  const assignTailorFn = useServerFn(assignTailor);

  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState<StitchingBookingView[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [available, setAvailable] = useState<StitchingBookingView[]>([]);

  // Complete measurement dialog
  const [activeBooking, setActiveBooking] = useState<StitchingBookingView | null>(null);
  const [options, setOptions] = useState<ExpertBookingOptions>({ models: [], measurements: [] });
  const [modelId, setModelId] = useState("");
  const [measurementId, setMeasurementId] = useState("");
  const [stitchingPrice, setStitchingPrice] = useState("");
  const [savingMeasurement, setSavingMeasurement] = useState(false);

  // Assign tailor dialog
  const [tailorBooking, setTailorBooking] = useState<StitchingBookingView | null>(null);
  const [tailors, setTailors] = useState<PanchayathStaffOption[]>([]);
  const [selectedTailorId, setSelectedTailorId] = useState("");
  const [savingTailor, setSavingTailor] = useState(false);

  async function loadBookings() {
    setLoading(true);
    try {
      const res = await listFn();
      if (!res.ok) {
        toast.error(res.error ?? "വിവരങ്ങൾ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല");
        return;
      }
      setBookings(res.bookings);
       setAvailable(res.available ?? []);
    } finally {
      setLoading(false);
    }
         

  }

  useEffect(() => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    void loadBookings();
  }, [allowed]);

  async function handleAccept(bookingId: string) {
    setBusyId(bookingId);
    try {
      const res = await acceptFn({ data: { bookingId } });
      if (!res.ok) {
        toast.error(res.error ?? "സ്വീകരിക്കാൻ കഴിഞ്ഞില്ല");
        return;
      }
      toast.success("അഭ്യർത്ഥന സ്വീകരിച്ചു (Request accepted)");
      await loadBookings();
    } finally {
      setBusyId(null);
    }
  }

  async function openMeasurementDialog(booking: StitchingBookingView) {
    if (!booking.customerId) {
      toast.error("കസ്റ്റമർ വിവരം ലഭ്യമല്ല (Missing customer)");
      return;
    }
    setActiveBooking(booking);
    setModelId(booking.modelId ?? "");
    setMeasurementId(booking.measurementId ?? "");
    setStitchingPrice(booking.stitchingPrice > 0 ? String(booking.stitchingPrice) : "");
    const res = await optionsFn({ data: { customerId: booking.customerId } });
    if (res.ok) {
      setOptions(res.options);
    } else {
      toast.error(res.error ?? "മോഡലുകൾ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല");
    }
  }

  async function handleSaveMeasurement() {
    if (!activeBooking) return;
    const selectedModel = options.models.find((m) => m.id === modelId);
    const priceNum = Number(stitchingPrice);
    if (!selectedModel) {
      toast.error("മോഡൽ തിരഞ്ഞെടുക്കുക (Select a model)");
      return;
    }
    if (!measurementId) {
      toast.error("അളവ് തിരഞ്ഞെടുക്കുക (Select a measurement)");
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      toast.error("സാധുവായ തയ്യൽ നിരക്ക് നൽകുക (Enter a valid price)");
      return;
    }

    setSavingMeasurement(true);
    try {
      const res = await completeFn({
        data: {
          bookingId: activeBooking.id,
          modelId: selectedModel.id,
          modelVersion: selectedModel.publishedVersion,
          measurementId,
          stitchingPrice: priceNum,
        },
      });
      if (!res.ok) {
        toast.error(res.error ?? "സേവ് ചെയ്യാൻ കഴിഞ്ഞില്ല");
        return;
      }
      toast.success("അളവ് വിവരങ്ങൾ സേവ് ചെയ്തു (Measurement completed)");
      setActiveBooking(null);
      await loadBookings();
    } finally {
      setSavingMeasurement(false);
    }
  }

  async function openTailorDialog(booking: StitchingBookingView) {
    if (!booking.panchayathId) {
      toast.error("പഞ്ചായത്ത് ലഭ്യമല്ല (No panchayath assigned)");
      return;
    }
    setTailorBooking(booking);
    setSelectedTailorId(booking.assignedTailorId ?? "");
    const res = await staffFn({ data: { panchayathId: booking.panchayathId } });
    if (res.ok) {
      setTailors(res.tailors);
    } else {
      toast.error(res.error ?? "ടെയ്‌ലർമാരെ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല");
    }
  }

  async function handleAssignTailor() {
    if (!tailorBooking || !selectedTailorId) {
      toast.error("ടെയ്‌ലറെ തിരഞ്ഞെടുക്കുക (Select a tailor)");
      return;
    }
    setSavingTailor(true);
    try {
      const res = await assignTailorFn({
        data: { bookingId: tailorBooking.id, tailorId: selectedTailorId },
      });
      if (!res.ok) {
        toast.error(res.error ?? "നിയോഗിക്കാൻ കഴിഞ്ഞില്ല");
        return;
      }
      toast.success("ടെയ്‌ലറെ നിയോഗിച്ചു (Tailor assigned)");
      setTailorBooking(null);
      await loadBookings();
    } finally {
      setSavingTailor(false);
    }
  }

  if (!allowed) {
    return (
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle>അനുമതിയില്ല (Access Denied)</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          ഈ പേജ് മെഷർമെന്റ് എക്സ്പെർട്ട് / അഡ്മിൻ ഉപയോക്താക്കൾക്ക് മാത്രമാണ്.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            അളവെടുപ്പ് ചുമതലകൾ (Measurement Tasks)
          </h1>
          <p className="text-sm text-muted-foreground">
            നിയോഗിച്ച ബുക്കിംഗുകൾ സ്വീകരിക്കുക, അളവ് രേഖപ്പെടുത്തുക, ടെയ്‌ലറെ നിയോഗിക്കുക.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadBookings()} disabled={loading}>
          <RefreshCw className="mr-2 size-4" />
          പുതുക്കുക (Refresh)
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          ലോഡ് ചെയ്യുന്നു... (Loading...)
        </div>
           ) : (
        <div className="space-y-6">
          {/* Available in your Panchayath (pending, not yet accepted) */}
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-foreground">
              ലഭ്യമായ പുതിയ അഭ്യർത്ഥനകൾ (Available in Your Panchayath)
            </h2>
            {available.length === 0 ? (
              <Card className="rounded-2xl">
                <CardContent className="py-6 text-center text-sm text-muted-foreground">
                  നിങ്ങളുടെ പഞ്ചായത്തിൽ പുതിയ അഭ്യർത്ഥനകൾ ഇല്ല (No pending requests in your panchayath).
                </CardContent>
              </Card>
            ) : (
              available.map((b) => (
                <Card key={b.id} className="rounded-2xl border-dashed">
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
                    <div className="min-w-[240px] space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{b.bookingNumber}</span>
                        <Badge variant="secondary">{statusLabel(b.status)}</Badge>
                        {b.panchayathName ? <Badge variant="outline">{b.panchayathName}</Badge> : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {methodLabel(b.collectionMethod)} · അളവ്: {b.quantity}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        സ്വീകരിച്ചതിന് ശേഷം മാത്രമേ ഉപഭോക്താവിന്റെ വിവരങ്ങൾ കാണാനാകൂ (Customer details shown after accepting).
                      </p>
                    </div>

                    <Button
                      size="sm"
                      disabled={busyId === b.id}
                      onClick={() => void handleAccept(b.id)}
                    >
                      {busyId === b.id ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="mr-2 size-4" />
                      )}
                      സ്വീകരിക്കുക (Accept)
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
          </div>

          {/* Your assigned / accepted bookings */}
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-foreground">
              എന്റെ ചുമതലകൾ (My Assigned Tasks)
            </h2>
            {bookings.length === 0 ? (
              <Card className="rounded-2xl">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  നിലവിൽ അളവെടുപ്പ് ചുമതലകൾ ഒന്നുമില്ല (No measurement tasks assigned yet).
                </CardContent>
              </Card>
            ) : (
              bookings.map((b) => (
                <Card key={b.id} className="rounded-2xl">
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
                    <div className="min-w-[240px] space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{b.bookingNumber}</span>
                        <Badge variant="secondary">{statusLabel(b.status)}</Badge>
                        {b.panchayathName ? <Badge variant="outline">{b.panchayathName}</Badge> : null}
                      </div>
                      <p className="text-sm text-foreground">
                        {b.customerName ?? "ഉപഭോക്താവ് (Customer)"}
                        {b.customerPhone ? ` · ${b.customerPhone}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {methodLabel(b.collectionMethod)} · മോഡൽ:{" "}
                        {b.modelId ?? "സ്ഥിരീകരിച്ചിട്ടില്ല (Pending)"}
                      </p>
                      {b.assignedTailorName ? (
                        <p className="text-xs text-muted-foreground">
                          ടെയ്‌ലർ (Tailor):{" "}
                          <span className="text-foreground">{b.assignedTailorName}</span>
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {b.status === "expert_assigned" ? (
                        <Button
                          size="sm"
                          disabled={busyId === b.id}
                          onClick={() => void handleAccept(b.id)}
                        >
                          <CheckCircle2 className="mr-2 size-4" />
                          സ്വീകരിക്കുക (Accept)
                        </Button>
                      ) : null}

                      {b.status === "measurement_in_progress" ? (
                        <Button size="sm" onClick={() => void openMeasurementDialog(b)}>
                          <Ruler className="mr-2 size-4" />
                          അളവ് പൂർത്തിയാക്കുക (Complete Measurement)
                        </Button>
                      ) : null}

                      {b.status === "measurement_completed" || b.status === "tailor_assigned" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void openTailorDialog(b)}
                        >
                          <Scissors className="mr-2 size-4" />
                          ടെയ്‌ലറെ നിയോഗിക്കുക (Assign Tailor)
                        </Button>
                      ) : null}

                      <Button asChild size="sm" variant="ghost">
                        <Link to="/measurements">അളവുകൾ (Measurements)</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      )}


      {/* Complete Measurement Dialog */}
      <Dialog open={Boolean(activeBooking)} onOpenChange={(o) => !o && setActiveBooking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              അളവ് & മോഡൽ സ്ഥിരീകരിക്കുക ({activeBooking?.bookingNumber})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>മോഡൽ (Garment Model)</Label>
              <Select value={modelId} onValueChange={setModelId}>
                <SelectTrigger>
                  <SelectValue placeholder="മോഡൽ തിരഞ്ഞെടുക്കുക (Select model)" />
                </SelectTrigger>
                <SelectContent>
                  {options.models.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name} ({m.code}) · v{m.publishedVersion}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>അളവ് (Saved Measurement)</Label>
              <Select value={measurementId} onValueChange={setMeasurementId}>
                <SelectTrigger>
                  <SelectValue placeholder="അളവ് തിരഞ്ഞെടുക്കുക (Select measurement)" />
                </SelectTrigger>
                <SelectContent>
                  {options.measurements.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.modelId} (v{m.modelVersion}) · {m.status} · {m.unit}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {options.measurements.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  ഈ ഉപഭോക്താവിന് അളവുകൾ ഇല്ല. ആദ്യം{" "}
                  <Link to="/measurements" className="underline">
                    അളവുകൾ (Measurements)
                  </Link>{" "}
                  പേജിൽ രേഖപ്പെടുത്തുക.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label>തയ്യൽ നിരക്ക് (₹ Stitching Price)</Label>
              <Input
                type="number"
                min={0}
                value={stitchingPrice}
                onChange={(e) => setStitchingPrice(e.target.value)}
                placeholder="ഉദാ: 650"
              />
            </div>

            <Button
              className="w-full"
              disabled={savingMeasurement}
              onClick={() => void handleSaveMeasurement()}
            >
              {savingMeasurement ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              സേവ് ചെയ്യുക (Save & Complete)
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Assign Tailor Dialog */}
      <Dialog open={Boolean(tailorBooking)} onOpenChange={(o) => !o && setTailorBooking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              ടെയ്‌ലറെ നിയോഗിക്കുക ({tailorBooking?.bookingNumber})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>പഞ്ചായത്തിലെ ടെയ്‌ലർ (Same-Panchayath Tailor)</Label>
              <Select value={selectedTailorId} onValueChange={setSelectedTailorId}>
                <SelectTrigger>
                  <SelectValue placeholder="ടെയ്‌ലറെ തിരഞ്ഞെടുക്കുക (Select tailor)" />
                </SelectTrigger>
                <SelectContent>
                  {tailors.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.fullName} {t.phone ? `(${t.phone})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {tailors.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  ഈ പഞ്ചായത്തിൽ ടെയ്‌ലർമാർ ഇല്ല. Staff പേജിൽ നിന്ന് പഞ്ചായത്ത് assign ചെയ്യുക.
                </p>
              ) : null}
            </div>

            <Button
              className="w-full"
              disabled={savingTailor || tailors.length === 0}
              onClick={() => void handleAssignTailor()}
            >
              {savingTailor ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              നിയോഗിക്കുക (Assign Tailor)
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
