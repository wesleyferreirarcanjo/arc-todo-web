import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Segmented, Select, Skeleton } from 'arc-frontend/react';
import { fetchDesignBoards, fetchDesignBoardImage, fetchDesignPageName, type DesignBoardRef } from '../../../lib/api/design';
import { downloadTaskEvidence } from '../../../lib/api/todos';
import type { DiscussionPlace } from '../../../lib/api/discussions';
import type { BlockOf } from './types';

interface Props { block: BlockOf<'picture'>; place: DiscussionPlace; taskIds?: string[] }

const Failed = () => <p className="discussion-quiet">This picture could not be loaded.</p>;

export function Picture(props: Props) {
  return props.block.design_page_id ? <DesignPicture {...props} /> : <EvidencePicture {...props} />;
}

function EvidencePicture({ block, place, taskIds = [] }: Props) {
  const [image, setImage] = useState('');
  const [failed, setFailed] = useState(false);
  const { orgId, projectId } = place;
  const tasks = taskIds.join();

  useEffect(() => {
    let stopped = false;
    let url = '';
    async function load() {
      // Evidence is read through its goal, and the block names only the evidence.
      for (const task of tasks.split(',').filter(Boolean)) {
        const file = await downloadTaskEvidence(orgId, projectId, task, block.evidence_id!).catch(() => null);
        if (!file) continue;
        if (stopped) return;
        url = URL.createObjectURL(file.blob);
        setImage(url);
        return;
      }
      throw new Error('not found');
    }
    load().catch(() => { if (!stopped) setFailed(true); });
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [block.evidence_id, orgId, projectId, tasks]);

  if (failed) return <Failed />;
  if (!image) return <Skeleton height="16rem" />;
  return <img className="discussion-picture discussion-in" src={image} alt={block.title ?? 'Picture'} />;
}

/** A page of the project's design, drawn. Its boards are switched here; Design opens from the link. */
function DesignPicture({ block, place }: Props) {
  const { orgId, projectId } = place;
  const pageId = block.design_page_id!;
  const [page, setPage] = useState<{ name: string; boards: DesignBoardRef[] } | null>(null);
  const [chosen, setChosen] = useState(block.design_board_id ?? '');
  const [images, setImages] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState('');

  useEffect(() => {
    let stopped = false;
    Promise.all([fetchDesignPageName(orgId, projectId, pageId), fetchDesignBoards(orgId, projectId, pageId)]).then(
      ([name, boards]) => {
        if (stopped) return;
        setPage({ name, boards });
        // On a narrow screen the narrowest board is the one that can be read.
        const narrow = window.innerWidth < 600 ? [...boards].sort((a, b) => a.width - b.width)[0] : undefined;
        setChosen((current) => (boards.some((b) => b.id === current) ? current : ((narrow ?? boards[0])?.id ?? '')));
      },
      (error: unknown) => {
        console.error('Could not read the design page', error);
        if (!stopped) setFailed('page');
      },
    );
    return () => { stopped = true; };
  }, [orgId, projectId, pageId]);

  const image = images[chosen];
  useEffect(() => {
    if (!page || !chosen || image) return undefined;
    let stopped = false;
    setFailed('');
    fetchDesignBoardImage(orgId, projectId, pageId, chosen).then(
      (src) => { if (!stopped) setImages((current) => ({ ...current, [chosen]: src })); },
      (error: unknown) => {
        console.error('Could not draw the design', error);
        if (!stopped) setFailed(chosen);
      },
    );
    return () => { stopped = true; };
  }, [orgId, projectId, pageId, page, chosen, image]);

  const boards = page?.boards ?? [];
  const board = boards.find((b) => b.id === chosen);
  const options = boards.map((b) => ({ value: b.id, label: b.name }));
  const link = `/organizations/${orgId}/projects/${projectId}/design?page=${encodeURIComponent(pageId)}${chosen ? `&board=${encodeURIComponent(chosen)}` : ''}`;
  return (
    <div className="design-picture">
      <div className="design-picture-bar">
        {options.length > 4 ? (
          <Select label="Board" hideLabel options={options} value={chosen} onSelect={setChosen} />
        ) : options.length > 1 ? (
          <Segmented label="Board" options={options} value={chosen} onSelect={setChosen} />
        ) : null}
        <Link className="text-link" to={link} target="_blank">Open in Design<Icon name="open-external" /></Link>
      </div>
      {failed ? <Failed /> : image ? (
        // Taller boards scroll inside their frame, so the next question stays near.
        <div className="design-picture-frame" tabIndex={0} role="group" aria-label={board?.name ?? page?.name}>
          <img key={chosen} className="discussion-in" src={image} alt={`${page?.name}: ${board?.name}`}
            style={{ maxWidth: board?.width }} />
        </div>
      ) : page && !boards.length ? <p className="discussion-quiet">“{page.name}” is still empty.</p>
        : <Skeleton height="20rem" />}
    </div>
  );
}
