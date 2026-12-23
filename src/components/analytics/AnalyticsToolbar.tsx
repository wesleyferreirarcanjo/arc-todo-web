import { useState } from 'react';
import { Field, Select } from 'arc-frontend/react';
import { PageFiltersToolbar } from '../PageFiltersToolbar';
import { ANALYTICS_PERIOD_OPTIONS } from '../../lib/api/analytics';
import type { AnalyticsPageFilters } from '../../lib/analytics/period';
import type { Organization } from '../../types/organization';
import type { Project } from '../../types/project';
import { AnalyticsMetricInfo } from './AnalyticsMetricInfo';
import { WindowPicker } from './SectionControls';

export function AnalyticsToolbar({
  filters,
  organizations,
  projectOptions,
  caption,
  onChange,
}: {
  filters: AnalyticsPageFilters;
  organizations: Organization[];
  projectOptions: Project[];
  caption: string;
  onChange: (next: AnalyticsPageFilters) => void;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileOverlayOpen, setMobileOverlayOpen] = useState(false);
  const extraOpen = filters.period === 'custom' || filters.compareMode === 'custom';
  const activeFilterCount =
    Number(Boolean(filters.organizationId)) +
    Number(Boolean(filters.projectId)) +
    Number(filters.period === 'custom') +
    Number(filters.period !== 'all' && filters.compareMode === 'custom');

  const filterPanel = (
    <>
      <Select
        className="board-filter-field analytics-toolbar-field"
        label="Organization"
        value={filters.organizationId}
        onSelect={(value) =>
          onChange({ ...filters, organizationId: value, projectId: '' })
        }
        options={[
          { value: '', label: 'All organizations' },
          ...organizations.map((organization) => ({
            value: organization.id,
            label: organization.name,
          })),
        ]}
      />
      <Select
        className="board-filter-field analytics-toolbar-field"
        label="Project"
        value={filters.projectId}
        onSelect={(value) => onChange({ ...filters, projectId: value })}
        options={[
          { value: '', label: 'All projects' },
          ...projectOptions.map((project) => ({
            value: project.id,
            label: project.name,
          })),
        ]}
      />

      <details className="analytics-extra" open={extraOpen || undefined}>
        <summary>Dates and comparison</summary>
        {filters.period === 'custom' && (
          <div className="analytics-date-row">
            <Field
              label="From"
              type="date"
              value={filters.from}
              onChange={(event) => onChange({ ...filters, from: event.target.value })}
            />
            <Field
              label="To"
              type="date"
              value={filters.to}
              onChange={(event) => onChange({ ...filters, to: event.target.value })}
            />
          </div>
        )}

        {filters.period !== 'all' && (
          <div className="analytics-date-row">
            <Select
              label="Compared with"
              value={filters.compareMode}
              onSelect={(value) =>
                onChange({
                  ...filters,
                  compareMode: value === 'custom' ? 'custom' : 'previous',
                })
              }
              options={[
                { value: 'previous', label: 'Previous window' },
                { value: 'custom', label: 'Another range' },
              ]}
            />
            {filters.compareMode === 'custom' && (
              <>
                <Field
                  label="Compare from"
                  type="date"
                  value={filters.compareFrom}
                  onChange={(event) =>
                    onChange({ ...filters, compareFrom: event.target.value })
                  }
                />
                <Field
                  label="Compare to"
                  type="date"
                  value={filters.compareTo}
                  onChange={(event) =>
                    onChange({ ...filters, compareTo: event.target.value })
                  }
                />
              </>
            )}
          </div>
        )}
      </details>
    </>
  );

  return (
    <header className="page-header analytics-toolbar">
      <div className="analytics-toolbar-title">
        <h1>Analytics</h1>
        <AnalyticsMetricInfo label="Analytics clocks">{caption}</AnalyticsMetricInfo>
      </div>

      <PageFiltersToolbar
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeFilterCount={activeFilterCount}
        panel={filterPanel}
        chips={
          <WindowPicker
            phoneLabel="Period"
            options={ANALYTICS_PERIOD_OPTIONS}
            value={filters.period}
            onSelect={(period) =>
              onChange({
                ...filters,
                period,
                compareMode: period === 'all' ? 'previous' : filters.compareMode,
              })
            }
          />
        }
        mobileOverlayOpen={mobileOverlayOpen}
        onMobileOverlayOpenChange={setMobileOverlayOpen}
        showToggleOnMobile
      />
    </header>
  );
}
