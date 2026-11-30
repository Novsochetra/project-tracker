import { projectDisplayName, projectDisplayRepo, type Project } from '@tracker/shared';
import { Folder, Plus } from 'lucide-react';
import type { Ref } from 'react';
import { useSheets } from '../../app/sheets/context';
import { Icon } from '../../components';
import { useIsPhone } from '../../lib/media';
import { FloatingButton } from '../../components/FloatingButton';
import { BottomBar, NavBar } from '../../navigation';
import { ProjectOptionsButton } from '../projects/ProjectOptionsButton';
import { BottomSearch } from './BottomSearch';
import styles from './ProjectScreen.module.css';

// New ticket is the floating button's, so the nav bar keeps only the project's options (PT-215: one
// New ticket a screen).
export function ProjectNavBar({ project }: { project: Project }) {
  return (
    <NavBar
      title={projectDisplayName(project)}
      backLabel="Projects"
      right={<ProjectOptionsButton projectKey={project.key} placement="navbar" />}
    />
  );
}

interface ProjectBottomBarProps {
  projectKey: string;
  searchOpen: boolean;
  onSearch: () => void;
  searchRef: Ref<HTMLButtonElement>;
}

export function ProjectBottomBar(props: ProjectBottomBarProps) {
  const { projectKey, searchOpen, onSearch, searchRef } = props;
  const sheets = useSheets();

  // Search sits at the bottom with New ticket, within a thumb's reach (PT-296).
  return (
    <BottomBar floating wide>
      <BottomSearch ref={searchRef} expanded={searchOpen} onSearch={onSearch} />
      <FloatingButton
        icon={Plus}
        aria-label="New ticket"
        onClick={() => sheets.open({ type: 'newTicket', projectKey })}
      />
    </BottomBar>
  );
}

export function ProjectToolbar({ project }: { project: Project }) {
  const isPhone = useIsPhone();
  const repo = projectDisplayRepo(project);
  if (isPhone) return null;

  return (
    <div className={styles.toolbar}>
      {repo && (
        <span className={styles.repo} title={repo}>
          <Icon icon={Folder} size={14} />
          <span className={styles.repoPath}>{repo}</span>
        </span>
      )}
    </div>
  );
}
