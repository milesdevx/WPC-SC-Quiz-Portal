"use client";

import { useState } from "react";
import { RegistrationProgramsSettings } from "@/components/super/registration-programs-settings";
import { SelfRegistrationToggle } from "@/components/super/settings-toggle";
import type { SettingsProgramItem } from "@/lib/auth/settings";

export function AccessRegistrationPanel({
  initialSelfRegistrationEnabled,
  initialPrograms,
  initialAllowedProgramIds,
}: {
  initialSelfRegistrationEnabled: boolean;
  initialPrograms: SettingsProgramItem[];
  initialAllowedProgramIds: string[];
}) {
  const [selfRegEnabled, setSelfRegEnabled] = useState(initialSelfRegistrationEnabled);

  return (
    <div className="space-y-5">
      <SelfRegistrationToggle
        initialEnabled={initialSelfRegistrationEnabled}
        onChange={setSelfRegEnabled}
      />
      <RegistrationProgramsSettings
        initialPrograms={initialPrograms}
        initialSelectedIds={initialAllowedProgramIds}
        selfRegistrationEnabled={selfRegEnabled}
      />
    </div>
  );
}
