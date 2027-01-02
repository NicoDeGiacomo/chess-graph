import { useGraphView } from '../hooks/useGraphView.tsx';
import { ChessboardPanel } from './ChessboardPanel.tsx';
import { MoveInput } from './MoveInput.tsx';
import { NodeDetails } from './NodeDetails.tsx';

/** The board and the selected node's details. The move field too, where the graph can be changed. */
export function Sidebar() {
  const { editor } = useGraphView();
  return (
    <aside className="w-full border-t md:border-t-0 md:border-l border-border-subtle flex flex-col bg-page overflow-hidden">
      <ChessboardPanel />
      {editor && <MoveInput />}
      <div className="flex-1 overflow-y-auto border-t border-border-subtle">
        <NodeDetails />
      </div>
    </aside>
  );
}
