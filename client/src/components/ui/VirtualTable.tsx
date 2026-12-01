import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef, useMemo, type HTMLAttributes } from 'react';

interface Column<T> {
  key: string;
  header: string;
  cell: (row: T, index: number) => React.ReactNode;
  width?: number;
  minWidth?: number;
  className?: string;
}

interface VirtualTableProps<T> {
  data: T[];
  columns: Column<T>[];
  rowHeight?: number;
  overscan?: number;
  className?: string;
  emptyMessage?: string;
  onRowClick?: (row: T, index: number) => void;
  rowKey?: keyof T | ((row: T) => string);
  stickyHeader?: boolean;
  highlightRow?: (row: T) => boolean;
}

export function VirtualTable<T extends Record<string, unknown>>({
  data,
  columns,
  rowHeight = 48,
  overscan = 5,
  className = '',
  emptyMessage = 'No data available',
  onRowClick,
  rowKey = 'id',
  stickyHeader = true,
  highlightRow,
}: VirtualTableProps<T>) {
  const parentRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: data.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan,
    paddingStart: stickyHeader ? rowHeight : 0,
  });

  const getRowKey = useMemo(() => {
    if (typeof rowKey === 'function') return rowKey;
    return (row: T) => String(row[rowKey]);
  }, [rowKey]);

  const totalWidth = useMemo(() => 
    columns.reduce((sum, col) => sum + (col.width || col.minWidth || 150), 0),
    [columns]
  );

  if (data.length === 0) {
    return (
      <div className={`w-full py-16 text-center text-ink-mute ${className}`}>
        <div className="text-sm">{emptyMessage}</div>
      </div>
    );
  }

  return (
    <div 
      ref={parentRef}
      className={`relative overflow-auto ${className}`}
      style={{ height: '100%', minHeight: '400px' }}
    >
      {/* Sticky Header */}
      {stickyHeader && (
        <div
          ref={headerRef}
          className="sticky top-0 z-10 bg-canvas/95 backdrop-blur-sm border-b border-hairline"
          style={{ width: totalWidth }}
        >
          <div className="flex" role="row">
            {columns.map((column, colIndex) => (
              <div
                key={column.key}
                className={`px-3.5 py-3 text-xs font-bold text-ink-mute uppercase tracking-wider whitespace-nowrap ${column.className || ''}`}
                style={{ 
                  width: column.width || column.minWidth || 150,
                  minWidth: column.minWidth || 150,
                }}
                role="columnheader"
              >
                {column.header}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Virtualized Rows */}
      <div
        style={{
          height: virtualizer.getTotalSize(),
          width: totalWidth,
          position: 'relative',
        }}
        role="grid"
      >
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const row = data[virtualRow.index];
          const isHighlighted = highlightRow?.(row);
          const key = getRowKey(row);

          return (
            <div
              key={key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: virtualRow.size,
                transform: `translateY(${virtualRow.start}px)`,
              }}
              className={`flex items-center ${
                isHighlighted 
                  ? 'bg-primary/5 border-l-4 border-l-primary' 
                  : 'hover:bg-canvas-soft transition-colors'
              }`}
              role="row"
              onClick={() => onRowClick?.(row, virtualRow.index)}
              tabIndex={onRowClick ? 0 : undefined}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && onRowClick) {
                  e.preventDefault();
                  onRowClick(row, virtualRow.index);
                }
              }}
            >
              {columns.map((column) => (
                <div
                  key={column.key}
                  className={`px-3.5 py-3 text-sm text-ink whitespace-nowrap overflow-hidden text-ellipsis ${column.className || ''}`}
                  style={{ 
                    width: column.width || column.minWidth || 150,
                    minWidth: column.minWidth || 150,
                  }}
                  role="gridcell"
                >
                  {column.cell(row, virtualRow.index)}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* Scroll indicator */}
      <div 
        className="fixed bottom-4 right-4 z-50 glass-panel px-3 py-1.5 rounded-xl text-xs text-ink-mute font-mono pointer-events-none"
        style={{ opacity: virtualizer.getScrollElement()?.scrollTop ? 1 : 0, transition: 'opacity 0.2s' }}
      >
        {virtualizer.getScrollElement() ? `Row ${virtualizer.getVirtualItems()[0]?.index + 1}–${virtualizer.getVirtualItems()[virtualizer.getVirtualItems().length - 1]?.index + 1} of ${data.length}` : ''}
      </div>
    </div>
  );
}

export default VirtualTable;