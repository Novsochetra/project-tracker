import type { Label, ProjectBoard } from '@tracker/shared';
import { CircleAlert } from 'lucide-react';
import { useEffect, useLayoutEffect } from 'react';
import { errorMessage, isNotFound, useBoard } from '../../api';
import { Button, EmptyState } from '../../components';
import { PullToRefresh } from '../../gestures';
import { useIsPhone } from '../../lib/media';
import { useNavigation, useScreen } from '../../navigation';
import { ProjectLabelsContext } from '../labels/projectLabels';
import { TicketBoard } from './board/TicketBoard';
import { FilterRow } from './FilterRow';
import { resetListView } from './listViewStore';
import { ProjectBottomBar, ProjectNavBar, ProjectToolbar } from './ProjectBars';
import { ProjectLoadingBar } from './ProjectLoadingBar';
import styles from './ProjectScreen.module.css';
import { TicketList } from './TicketList';
import { useViewMode } from './viewModeStore';
import { ProjectSearch } from './search/ProjectSearch';
import { useProjectSearch } from './search/useProjectSearch';
import { useSearchLayout } from './search/useSearchLayout';

const NO_LABELS: readonly Label[] = [];

interface ProjectViewProps {
  board: ProjectBoard;
  onRefresh: () => Promise<unknown>;
}

function ProjectView({ board, onRefresh }: ProjectViewProps) {
  const { scrollRef } = useScreen();
  const { project } = board;
  const viewMode = useViewMode(project.key);
  const { search, inputRef, capsuleRef } = useProjectSearch();
  const isPhone = useIsPhone();
  useSearchLayout(project.key, isPhone, search);

  return (
    <ProjectLabelsContext value={board.labels ?? NO_LABELS}>
      <ProjectNavBar project={project} />
      <PullToRefresh onRefresh={onRefresh} scrollRef={scrollRef}>
        <div className={styles.page} data-view={viewMode}>
          <ProjectToolbar project={project} />
          <FilterRow board={board} />
          {viewMode === 'board' ? <TicketBoard board={board} /> : <TicketList board={board} />}
        </div>
      </PullToRefresh>
      <ProjectBottomBar
        projectKey={project.key}
        searchOpen={search.open}
        onSearch={search.start}
        searchRef={capsuleRef}
      />
      {isPhone && <ProjectSearch board={board} search={search} inputRef={inputRef} />}
    </ProjectLabelsContext>
  );
}

function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <EmptyState
      icon={CircleAlert}
      title="Couldn't load this project"
      text={errorMessage(error)}
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}

// Opening a project shows All with an empty search (SPEC §3); coming back from a ticket keeps them.
function useFreshListView(projectKey: string): void {
  useLayoutEffect(() => resetListView(projectKey), [projectKey]);
}

function useLeaveMissingProject(error: Error | null): void {
  const { isTop } = useScreen();
  const { replace } = useNavigation();
  const missing = error !== null && isNotFound(error);
  useEffect(() => {
    if (missing && isTop) replace('/');
  }, [missing, isTop, replace]);
}

export function ProjectScreen({ projectKey }: { projectKey: string }) {
  const { data, error, refetch } = useBoard(projectKey);
  useFreshListView(projectKey);
  useLeaveMissingProject(error);
  if (data) return <ProjectView board={data} onRefresh={() => refetch()} />;

  return (
    <>
      <ProjectLoadingBar />
      {error && !isNotFound(error) && <LoadError error={error} onRetry={() => void refetch()} />}
    </>
  );
}
