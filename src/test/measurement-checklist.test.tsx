import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MeasurementChecklist } from "@/components/garments/measurement-checklist";
import type { MeasurementPoint } from "@/lib/garment-models";

function makePoint(overrides: Partial<MeasurementPoint> & { id: string; name: string }): MeasurementPoint {
  return {
    nameMl: overrides.name,
    bodyArea: "Upper body",
    unit: "inch",
    required: false,
    instructionEn: "",
    instructionMl: "",
    referenceImage: "",
    videoUrl: "",
    ...overrides,
  };
}

describe("MeasurementChecklist", () => {
  it("shows empty message when there are no measurement points", () => {
    render(<MeasurementChecklist points={[]} />);
    expect(screen.getByText(/No measurement points yet/i)).toBeInTheDocument();
  });

  it("shows required points first and keeps optional points collapsed until toggled", () => {
    const points: MeasurementPoint[] = [
      makePoint({ id: "1", name: "Shoulder", nameMl: "തോൾ", required: true }),
      makePoint({ id: "2", name: "Bust", nameMl: "മാറ്", required: true }),
      makePoint({ id: "3", name: "Waist", nameMl: "അര", required: true }),
      makePoint({ id: "4", name: "Hip", nameMl: "ഇടുപ്പ്", required: false }),
      makePoint({ id: "5", name: "Armhole", nameMl: "കൈക്കുഴി", required: false }),
    ];

    render(<MeasurementChecklist points={points} />);

    // Required points are visible by default
    expect(screen.getByText(/Shoulder/)).toBeInTheDocument();
    expect(screen.getByText(/Bust/)).toBeInTheDocument();
    expect(screen.getByText(/Waist/)).toBeInTheDocument();

    // Optional points are hidden by default
    expect(screen.queryByText(/Hip/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Armhole/)).not.toBeInTheDocument();

    // Expand optional points
    const toggle = screen.getByRole("button", { name: /Show Optional Measurements \(2\)/i });
    fireEvent.click(toggle);

    expect(screen.getByText(/Hip/)).toBeInTheDocument();
    expect(screen.getByText(/Armhole/)).toBeInTheDocument();

    // Collapse optional points again
    fireEvent.click(screen.getByRole("button", { name: /Hide Optional Measurements/i }));
    expect(screen.queryByText(/Hip/)).not.toBeInTheDocument();
  });

  it("omits the optional toggle when all points are required", () => {
    const points: MeasurementPoint[] = [
      makePoint({ id: "1", name: "Shoulder", nameMl: "തോൾ", required: true }),
    ];

    render(<MeasurementChecklist points={points} />);
    expect(screen.getByText(/Shoulder/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Optional Measurements/i })).not.toBeInTheDocument();
  });
});
