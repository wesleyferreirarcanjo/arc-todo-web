import { useEffect, useState } from 'react';
import { Button, Dialog, Skeleton } from 'arc-frontend/react';
import { fetchDesignBoardImage, fetchDesignBoards } from '../../../lib/api/design';
import type { DiscussionOption, DiscussionPlace } from '../../../lib/api/discussions';
import { SketchFrame } from './Sketch';

/** What an option looks like, above its words. Choosing stays a press anywhere on the option. `still`: nothing to press. */
export function OptionPicture({ option, place, still }: { option: DiscussionOption; place: DiscussionPlace; still?: boolean }) {
  const [image, setImage] = useState('');
  const [failed, setFailed] = useState(false);
  const [large, setLarge] = useState(false);
  const { orgId, projectId } = place;
  const { design_page_id: page, design_board_id: board, html, label } = option;

  useEffect(() => {
    if (!page) return undefined;
    let stopped = false;
    (async () => {
      // The narrowest board is the one that reads in a small frame.
      const id = board ?? [...(await fetchDesignBoards(orgId, projectId, page))].sort((a, b) => a.width - b.width)[0]?.id;
      if (!id) throw new Error('The design page is empty');
      const src = await fetchDesignBoardImage(orgId, projectId, page, id);
      if (!stopped) setImage(src);
    })().catch((error: unknown) => {
      console.error('Could not draw an option', error);
      if (!stopped) setFailed(true);
    });
    return () => { stopped = true; };
  }, [orgId, projectId, page, board]);

  if (html) return <div className="option-picture"><SketchFrame fit still={still} className="option-sketch" title={label} html={html} /></div>;
  if (failed) return <div className="option-picture"><p className="discussion-quiet">This picture could not be loaded.</p></div>;
  if (!image) return <div className="option-picture"><Skeleton height="100%" /></div>;
  return (
    <div className="option-picture">
      <img className="discussion-in" src={image} alt="" />
      {!still && (
        <>
          <Button className="option-larger" size="sm" icon="expand" aria-label={`See larger: ${label}`} onClick={() => setLarge(true)} />
          <Dialog open={large} onClose={() => setLarge(false)} title={label}>
            <img className="option-large" src={image} alt={label} />
          </Dialog>
        </>
      )}
    </div>
  );
}
