'use client';

import { useState } from 'react';
import { useSessionTimer } from '@/hooks/useSessionTimer';
import { Clock, RefreshCw, X, AlertTriangle } from 'lucide-react';

export function SessionExpiryNotifier() {
    const { isExpiringSoon, formattedTime, extendSession, isExtending } = useSessionTimer();
    const [dismissed, setDismissed] = useState(false);

    if (!isExpiringSoon || dismissed) {
        return null;
    }

    return (
        <div className="fixed bottom-20 right-6 z-50 max-w-sm rounded-2xl border border-amber-500/40 bg-card p-4 shadow-2xl shadow-amber-500/20 animate-in slide-in-from-bottom-5 duration-300">
            <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-500 border border-amber-500/30">
                    <AlertTriangle className="size-5" />
                </div>

                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-foreground">Phiên sắp hết hạn</h4>
                        <button
                            type="button"
                            onClick={() => setDismissed(true)}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="Đóng thông báo"
                        >
                            <X className="size-3.5" />
                        </button>
                    </div>

                    <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed">
                        Phiên đăng nhập của bạn sẽ hết hạn sau <span className="font-mono font-bold text-amber-500">{formattedTime}</span>. Vui lòng gia hạn để tiếp tục làm việc.
                    </p>

                    <div className="mt-3 flex items-center gap-2">
                        <button
                            type="button"
                            onClick={async () => {
                                await extendSession();
                                setDismissed(false);
                            }}
                            disabled={isExtending}
                            className="flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-[0_0_12px_var(--glow)] transition hover:-translate-y-0.5 disabled:opacity-50"
                        >
                            <RefreshCw className={`size-3.5 ${isExtending ? 'animate-spin' : ''}`} />
                            <span>{isExtending ? 'Đang gia hạn...' : 'Gia hạn phiên'}</span>
                        </button>

                        <span className="flex items-center gap-1 text-[10px] text-muted-foreground font-mono">
                            <Clock className="size-3" />
                            +30 ngày
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}

