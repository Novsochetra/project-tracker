import { filterTabs, resolveFilter, type ProjectBoard } from '@tracker/shared';
import { SearchField } from '../../components/SearchField';
import { Segmented, type SegmentedOption } from '../../components/Segmented';
import { useIsPhone } from '../../lib/media';
import { LabelFilter } from './LabelFilter';
import {
  pickedLabel,
  setListFilter,
  setListLabel,
  setListQuery,
  useListView,
} from './listViewStore';
import styles from './ProjectScreen.module.css';
import { FilterTabs } from './tabs/FilterTabs';
import { setViewMode, useViewMode, type ViewMode } from './viewModeStore';

export interface FilterRowProps {
  board: ProjectBoard;
}

const viewOptions: SegmentedOption<ViewMode>[] = [
  { value: 'list', label: 'List' },
  { value: 'board', label: 'Board' },
];

// Desktop only: a phone searches from the bottom bar and picks List or Board in ••• (PT-296).
function FilterTools({ projectKey }: { projectKey: string }) {
  const { query } = useListView(projectKey);
  const viewMode = useViewMode(projectKey);

  return (
    <div className={styles.tools}>
      <SearchField
        aria-label="Search tickets"
        placeholder="Search tickets"
        value={query}
        onChange={(event) => setListQuery(projectKey, event.currentTarget.value)}
      />
      <Segmented
        aria-label="Show tickets as"
        options={viewOptions}
        value={viewMode}
        onChange={(next) => setViewMode(projectKey, next)}
        className={styles.viewSwitch}
      />
    </div>
  );
}

export function FilterRow({ board }: FilterRowProps) {
  const { project, statuses, tickets, labels = [] } = board;
  const view = useListView(project.key);
  const isPhone = useIsPhone();

  return (
    <div className={styles.filters}>
      <div className={styles.statusFilters}>
        <FilterTabs
          tabs={filterTabs(statuses, tickets)}
          value={resolveFilter(statuses, view.filter)}
          onChange={(next) => setListFilter(project.key, next)}
        />
        {labels.length > 0 && (
          <LabelFilter
            labels={labels}
            picked={pickedLabel(view, labels)}
            onChange={(label) => setListLabel(project.key, label)}
          />
        )}
      </div>
      {!isPhone && <FilterTools projectKey={project.key} />}
    </div>
  );
}
