import type { ReactNode } from 'react';
import { Segmented, Select, Tabs } from 'arc-frontend/react';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';

interface SectionProps<T extends string> {
  label: string;
  idBase: string;
  sections: { id: T; label: string }[];
  selected: T;
  onSelect: (id: T) => void;
}

/** The sections of an Operate page: tabs on desktop, one labelled select on phones. The section itself goes in a SectionPanel with the same idBase. */
export function SectionTabs<T extends string>({
  label,
  idBase,
  sections,
  selected,
  onSelect,
}: SectionProps<T>) {
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  if (isPhone) {
    return (
      <Select
        className="analytics-phone-select"
        label="View"
        value={selected}
        onSelect={(id) => onSelect(id as T)}
        options={sections.map((section) => ({ value: section.id, label: section.label }))}
      />
    );
  }
  return (
    <Tabs
      label={label}
      idBase={idBase}
      tabs={sections}
      selected={selected}
      onSelect={(id) => onSelect(id as T)}
    />
  );
}

export function SectionPanel({
  idBase,
  selected,
  children,
}: {
  idBase: string;
  selected: string;
  children: ReactNode;
}) {
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  const tabPanel = {
    role: 'tabpanel',
    id: `${idBase}-${selected}-panel`,
    'aria-labelledby': `${idBase}-${selected}`,
  };
  return (
    <div className="section-panel" {...(isPhone ? null : tabPanel)}>
      {children}
    </div>
  );
}

/** The time window: every choice in view on desktop, one labelled select on phones. */
export function WindowPicker<T extends string>({
  options,
  value,
  onSelect,
  phoneLabel = 'Window',
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onSelect: (value: T) => void;
  phoneLabel?: string;
}) {
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  const shared = {
    options: [...options],
    value,
    onSelect: (next: string) => onSelect(next as T),
  };
  return isPhone ? (
    <Select className="analytics-phone-select" label={phoneLabel} {...shared} />
  ) : (
    <Segmented label="Time window" {...shared} />
  );
}
