export type ProgressionKind = "ACADEMIC_YEAR" | "TVET_LEVEL";

export interface StructureLabels {
  structureName: string;
  programLabel: string;
  levelLabel: string;
  termLabel: string;
  progressionKind: ProgressionKind;
  defaultLevels: Array<{ rank: number; name: string }>;
}

/**
 * Returns display labels and progression rules for an academic structure code.
 * Internal DB code `DIPLOMA` represents TVET; `DEGREE` represents Degree.
 */
export function getStructureLabels(divisionCode: string | null | undefined): StructureLabels {
  if (divisionCode === "DEGREE") {
    return {
      structureName: "Degree",
      programLabel: "Study Program",
      levelLabel: "Academic Year",
      termLabel: "Semester",
      progressionKind: "ACADEMIC_YEAR",
      defaultLevels: [
        { rank: 1, name: "Year I" },
        { rank: 2, name: "Year II" },
        { rank: 3, name: "Year III" },
        { rank: 4, name: "Year IV" },
        { rank: 5, name: "Year V" },
      ],
    };
  }
  return {
    structureName: "TVET",
    programLabel: "Occupational Program",
    levelLabel: "TVET Level",
    termLabel: "Term / Semester",
    progressionKind: "TVET_LEVEL",
    defaultLevels: [
      { rank: 1, name: "Level I" },
      { rank: 2, name: "Level II" },
      { rank: 3, name: "Level III" },
      { rank: 4, name: "Level IV" },
      { rank: 5, name: "Level V" },
    ],
  };
}

export function progressionKindForDivisionCode(
  divisionCode: string | null | undefined,
): ProgressionKind {
  return divisionCode === "DEGREE" ? "ACADEMIC_YEAR" : "TVET_LEVEL";
}
