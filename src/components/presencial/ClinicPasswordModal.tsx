import { useState, type FormEvent } from "react";
import { KeyRound, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { requestPasswordReset } from "@/lib/auth-access";
import { PASSWORD_RESET_NOTICE } from "@/lib/auth-access-errors";

interface Props {
  email?: string | null;
}

/** Permite ao gestor da clínica trocar para uma senha mais segura ou solicitar recuperação por e-mail. */
export function ClinicPasswordModal({ email }: Props) {
  const [open, setOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Escolha uma senha mais segura com pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("As duas senhas não conferem.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success("Senha atualizada com sucesso!");
      setNewPassword("");
      setConfirmPassword("");
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível alterar a senha agora.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!email) {
      toast.error("Nenhum e-mail vinculado à sessão.");
      return;
    }
    setResetBusy(true);
    try {
      await requestPasswordReset(email, "paciente");
      toast.success(PASSWORD_RESET_NOTICE);
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-12 gap-2">
          <KeyRound size={16} /> Alterar senha
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-black">
            <KeyRound size={18} className="text-emerald-700" />
            Alterar ou recuperar senha
          </DialogTitle>
          <DialogDescription>
            {email ? `Conta conectada: ${email}. ` : ""}
            Defina uma senha própria mais segura para o painel da clínica.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="clinic-new-pass">Nova senha (mínimo 8 caracteres)</Label>
            <Input
              id="clinic-new-pass"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Digite a nova senha"
              autoComplete="new-password"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="clinic-confirm-pass">Confirmar nova senha</Label>
            <Input
              id="clinic-confirm-pass"
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repita a nova senha"
              autoComplete="new-password"
            />
          </div>
          <Button type="submit" disabled={busy} className="h-11 w-full bg-emerald-700 font-bold text-white hover:bg-emerald-800">
            {busy ? <Loader2 size={16} className="mr-2 animate-spin" /> : null}
            Salvar nova senha
          </Button>
        </form>

        <div className="border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={resetBusy}
            onClick={() => void handleSendResetEmail()}
            className="w-full gap-2 text-xs text-muted-foreground hover:text-foreground"
          >
            {resetBusy ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
            Esqueci a senha (enviar link de redefinição por e-mail)
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
