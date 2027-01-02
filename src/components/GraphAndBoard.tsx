import { useState, type RefObject } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { GraphCanvas } from './GraphCanvas.tsx';
import { Sidebar } from './Sidebar.tsx';

interface GraphAndBoardProps {
  /** Which of the two a phone shows first. */
  firstOnPhones: 'board' | 'graph';
  collapsedNodes: Set<string>;
  toggleCollapse: (nodeId: string) => void;
  nodePositionsRef: RefObject<Map<string, { x: number; y: number }>>;
}

/**
 * The graph beside the board and the node's details. On small screens they don't fit side by
 * side, so a button switches between them. Put it in a row that fills the page's height.
 */
export function GraphAndBoard({ firstOnPhones, collapsedNodes, toggleCollapse, nodePositionsRef }: GraphAndBoardProps) {
  const [mobileView, setMobileView] = useState(firstOnPhones);

  return (
    <>
      <div className={`flex-1 min-h-0 ${mobileView === 'graph' ? 'flex' : 'hidden'} md:flex`}>
        <ReactFlowProvider>
          <GraphCanvas collapsedNodes={collapsedNodes} toggleCollapse={toggleCollapse} nodePositionsRef={nodePositionsRef} />
        </ReactFlowProvider>
      </div>
      <div className={`${mobileView === 'board' ? 'flex' : 'hidden'} md:flex w-full md:w-[35%] md:min-w-[300px] md:max-w-[450px] min-h-0`}>
        <Sidebar />
      </div>
      <button
        type="button"
        onClick={() => setMobileView((v) => (v === 'board' ? 'graph' : 'board'))}
        className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-20 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-full px-5 py-2 shadow-lg"
        aria-label={mobileView === 'board' ? 'Show graph view' : 'Show board view'}
      >
        {mobileView === 'board' ? 'Show graph' : 'Show board'}
      </button>
    </>
  );
}
