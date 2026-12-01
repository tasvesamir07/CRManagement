interface ShimmerLineProps {
  className?: string;
  rounded?: 'none' | 'sm' | 'md' | 'lg' | 'full';
}

export const ShimmerLine = ({ 
  className = '', 
  rounded = 'sm' 
}: ShimmerLineProps) => (
  <div className={`shimmer-bg rounded-${rounded} ${className}`} />
);

interface BrandedSkeletonProps {
  variant?: 'card' | 'table' | 'stats' | 'list' | 'detail' | 'form' | 'chart';
  count?: number;
  rows?: number;
  cols?: number;
  className?: string;
}

/**
 * Branded skeleton that matches the app's design system with glassmorphism
 * and cyber-grid aesthetic
 */
export const BrandedSkeleton = ({ 
  variant = 'card', 
  count = 3, 
  rows = 5, 
  cols = 5,
  className = ''
}: BrandedSkeletonProps) => {
  const baseCardClass = "bg-canvas/60 backdrop-blur-sm border border-hairline/60 rounded-xl shadow-lg";
  
  const variants = {
    card: (
      <div className={`grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-5 ${className}`}>
        {[...Array(count)].map((_, i) => (
          <div key={i} className={`${baseCardClass} p-5 space-y-4 animate-in fade-in duration-300`} style={{ animationDelay: `${i * 50}ms` }}>
            <div className="flex justify-between items-start">
              <div className="space-y-2">
                <ShimmerLine className="h-4 w-28 rounded-md" />
                <ShimmerLine className="h-3.5 w-40 rounded-sm" />
              </div>
              <ShimmerLine className="h-6 w-12 rounded-full" />
            </div>
            <div className="space-y-2 pt-2 border-t border-hairline/30">
              <ShimmerLine className="h-3 w-3/4 rounded-sm" />
              <ShimmerLine className="h-3 w-1/2 rounded-sm" />
            </div>
            <div className="flex justify-end gap-3 pt-3 border-t border-hairline/30">
              <ShimmerLine className="h-7 w-16 rounded-md" />
              <ShimmerLine className="h-7 w-16 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    ),
    stats: (
      <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 ${className}`}>
        {[...Array(count)].map((_, i) => (
          <div key={i} className={`${baseCardClass} p-5 flex flex-col justify-between h-32 animate-in fade-in duration-300`} style={{ animationDelay: `${i * 50}ms` }}>
            <div className="space-y-3">
              <ShimmerLine className="h-3.5 w-24 rounded-sm" />
              <ShimmerLine className="h-8 w-16 rounded-md" />
            </div>
            <div className="flex justify-between items-center mt-4 pt-2">
              <ShimmerLine className="h-3 w-28 rounded-sm" />
              <ShimmerLine className="h-8 w-8 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    ),
    table: (
      <div className={`${baseCardClass} overflow-hidden ${className}`}>
        <div className="px-6 py-4 border-b border-hairline/30 flex items-center justify-between">
          <ShimmerLine className="h-4 w-40 rounded-sm" />
          <ShimmerLine className="h-7 w-24 rounded-md" />
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-hairline/20">
            <thead>
              <tr className="bg-canvas-soft/30">
                {[...Array(cols)].map((_, i) => (
                  <th key={i} className="py-3 px-6 text-left">
                    <ShimmerLine className="h-3 w-16 rounded-sm" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/20">
              {[...Array(rows)].map((_, rIdx) => (
                <tr key={rIdx} className="animate-in fade-in duration-200" style={{ animationDelay: `${rIdx * 30}ms` }}>
                  {[...Array(cols)].map((_, cIdx) => (
                    <td key={cIdx} className="py-4 px-6">
                      <ShimmerLine className={`h-3 rounded-sm ${
                        cIdx === 0 ? 'w-24' : cIdx === 1 ? 'w-36' : 'w-16'
                      }`} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    ),
    list: (
      <div className={`space-y-4 ${className}`}>
        {[...Array(count)].map((_, i) => (
          <div key={i} className={`${baseCardClass} p-5 flex items-center gap-4 animate-in fade-in duration-300`} style={{ animationDelay: `${i * 50}ms` }}>
            <ShimmerLine className="w-12 h-12 rounded-full shrink-0" />
            <div className="flex-1 space-y-2 min-w-0">
              <ShimmerLine className="h-4 w-3/4 rounded-md" />
              <ShimmerLine className="h-3 w-1/2 rounded-sm" />
              <ShimmerLine className="h-3 w-2/3 rounded-sm" />
            </div>
            <ShimmerLine className="h-8 w-20 rounded-md shrink-0" />
          </div>
        ))}
      </div>
    ),
    detail: (
      <div className={`${baseCardClass} p-6 space-y-6 ${className}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2 flex-1">
            <ShimmerLine className="h-5 w-48 rounded-md" />
            <ShimmerLine className="h-4 w-3/4 rounded-sm" />
            <div className="flex flex-wrap gap-2">
              <ShimmerLine className="h-5 w-16 rounded-full" />
              <ShimmerLine className="h-5 w-20 rounded-full" />
              <ShimmerLine className="h-5 w-14 rounded-full" />
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <ShimmerLine className="h-9 w-9 rounded-full" />
            <ShimmerLine className="h-8 w-24 rounded-md" />
          </div>
        </div>
        <div className="border-t border-hairline/30 pt-6 space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="space-y-2">
              <ShimmerLine className="h-3.5 w-24 rounded-sm" />
              <ShimmerLine className="h-4 w-full rounded-sm" />
            </div>
          ))}
        </div>
        <div className="border-t border-hairline/30 pt-6 flex justify-end gap-3">
          <ShimmerLine className="h-9 w-28 rounded-md" />
          <ShimmerLine className="h-9 w-28 rounded-md" />
        </div>
      </div>
    ),
    form: (
      <div className={`${baseCardClass} p-6 space-y-5 ${className}`}>
        {[...Array(5)].map((_, i) => (
          <div key={i} className="space-y-2 animate-in fade-in duration-200" style={{ animationDelay: `${i * 40}ms` }}>
            <ShimmerLine className="h-3.5 w-20 rounded-sm" />
            <div className="flex items-center gap-3">
              <ShimmerLine className="h-9 w-full rounded-md" />
              <ShimmerLine className="h-9 w-24 rounded-md shrink-0" />
            </div>
          </div>
        ))}
        <div className="border-t border-hairline/30 pt-5 flex justify-end gap-3">
          <ShimmerLine className="h-9 w-20 rounded-md" />
          <ShimmerLine className="h-9 w-24 rounded-md" />
        </div>
      </div>
    ),
    chart: (
      <div className={`${baseCardClass} p-6 ${className}`}>
        <div className="flex items-center justify-between mb-6">
          <ShimmerLine className="h-5 w-36 rounded-md" />
          <div className="flex gap-2">
            <ShimmerLine className="h-7 w-16 rounded-md" />
            <ShimmerLine className="h-7 w-16 rounded-md" />
          </div>
        </div>
        <div className="h-64 space-y-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="flex items-end h-full gap-1.5">
              {[...Array(7)].map((_, j) => (
                <div key={j} className="flex-1 rounded-t" style={{ 
                  height: `${20 + Math.random() * 60}%`,
                  animationDelay: `${(i * 7 + j) * 10}ms`,
                }}>
                  <ShimmerLine className="w-full h-full rounded-t" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex justify-between items-center mt-4 pt-4 border-t border-hairline/30">
          <ShimmerLine className="h-3 w-20 rounded-sm" />
          <ShimmerLine className="h-3 w-20 rounded-sm" />
          <ShimmerLine className="h-3 w-20 rounded-sm" />
        </div>
      </div>
    ),
  };

  return variants[variant] || variants.card;
};

// Backward compatibility exports
export const StatCardSkeleton = () => <BrandedSkeleton variant="stats" count={4} />;
export const TableSkeleton = ({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) => <BrandedSkeleton variant="table" rows={rows} cols={cols} />;
export const CardSkeleton = ({ count = 3 }: { count?: number }) => <BrandedSkeleton variant="card" count={count} />;

export default {
  BrandedSkeleton,
  StatCardSkeleton,
  TableSkeleton,
  CardSkeleton,
  ShimmerLine
};
