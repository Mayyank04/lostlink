import React from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { AlertTriangle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'destructive' | 'warning' | 'primary';
  isLoading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'destructive',
  isLoading = false,
}) => {
  const iconStyle =
    variant === 'destructive'
      ? 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] border border-[var(--ll-danger-border)]'
      : variant === 'warning'
      ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] border border-[var(--ll-warning-border)]'
      : 'bg-[var(--ll-info-bg)] text-[var(--ll-info)] border border-[var(--ll-info-border)]';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isLoading}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'destructive' ? 'destructive' : 'primary'}
            size="sm"
            onClick={onConfirm}
            isLoading={isLoading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <div
          className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
            iconStyle
          )}
          aria-hidden="true"
        >
          {variant === 'primary' ? (
            <Info className="w-5 h-5" />
          ) : (
            <AlertTriangle className="w-5 h-5" />
          )}
        </div>
        <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">{message}</p>
      </div>
    </Modal>
  );
};
