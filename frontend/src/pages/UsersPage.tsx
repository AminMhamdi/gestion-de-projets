import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Search, Trash2, UserX } from 'lucide-react';
import type { Role, UserDeletionCheckDTO, UserDTO } from '@gp/shared';
import { ApiError, errorMessage } from '../api/client';
import { fetchDeletionCheck, userApi, useMutate, useUsers } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, LoadingRows, useToast } from '../components/Feedback';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Badge, Button, PageHeader } from '../components/ui';
import { UserFormModal } from '../forms/UserForm';
import { fullName, initials, plural, ROLE_LABELS } from '../lib/format';
import { useDebounced } from '../lib/useDebounced';

const roleTone: Record<Role, 'info' | 'success' | 'neutral'> = { ADMIN: 'neutral', CHEF_PROJET: 'info', EMPLOYE: 'success' };

function DeleteUserFlow({ user, onClose }: { user: UserDTO; onClose: () => void }) {
  const toast = useToast();
  const remove = useMutate(userApi.remove);
  const [check, setCheck] = useState<UserDeletionCheckDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchDeletionCheck(user.id)
      .then((c) => alive && setCheck(c))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [user.id]);

  if (error) {
    return (
      <Modal title="Suppression impossible" onClose={onClose}>
        <p className="small">{error}</p>
        <div className="form-actions">
          <Button onClick={onClose}>Fermer</Button>
        </div>
      </Modal>
    );
  }
  if (!check) {
    return (
      <Modal title={`Supprimer ${fullName(user)} ?`} onClose={onClose}>
        <LoadingRows rows={2} />
      </Modal>
    );
  }
  if (!check.allowed) {
    return (
      <Modal title="Suppression impossible" onClose={onClose}>
        <div className="stack">
          <div className="alert tone-warning">
            <UserX size={18} style={{ flex: 'none' }} aria-hidden />
            <div>{check.reason}</div>
          </div>
          {check.tachesEnCours.length ? (
            <div className="small">
              Tâches en cours :
              <ul>
                {check.tachesEnCours.map((t) => (
                  <li key={t.id}>
                    {t.titre} <span className="muted">({t.projectNom})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="form-actions">
            <Button variant="primary" onClick={onClose}>
              Compris
            </Button>
          </div>
        </div>
      </Modal>
    );
  }
  return (
    <ConfirmDialog
      title={`Supprimer ${fullName(user)} ?`}
      danger
      typeToConfirm={user.email}
      message={
        <>
          Le compte <strong>{user.email}</strong> sera supprimé et ne pourra plus se connecter.
          {check.tachesADesaffecter > 0 ? (
            <> Ses {plural(check.tachesADesaffecter, 'tâche', 'tâches')} (non commencées ou terminées) deviendront « Non assignées ».</>
          ) : null}
        </>
      }
      confirmLabel="Supprimer le compte"
      onClose={onClose}
      onConfirm={async () => {
        try {
          await remove.mutateAsync(user.id);
          toast.success(`Compte de ${fullName(user)} supprimé.`);
          onClose();
        } catch (err) {
          toast.error(err instanceof ApiError ? err.message : errorMessage(err));
          onClose();
        }
      }}
    />
  );
}

export function UsersPage() {
  const { user: me } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const roleParam = params.get('role') ?? '';
  const roleFilter: Role | '' = roleParam === 'ADMIN' || roleParam === 'CHEF_PROJET' || roleParam === 'EMPLOYE' ? roleParam : '';
  const sort = params.get('tri') === 'recent' ? 'recent' : 'nom';
  const q = useDebounced(search.trim());
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  const setRoleFilter = (r: Role | '') => setParam('role', r);
  useEffect(() => {
    if (q !== (params.get('q') ?? '')) setParam('q', q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const users = useUsers(q || undefined);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserDTO | null>(null);
  const [deleting, setDeleting] = useState<UserDTO | null>(null);
  const rows = (users.data ?? [])
    .filter((u) => !roleFilter || u.role === roleFilter)
    .sort((a, b) => (sort === 'recent' ? b.createdAt.localeCompare(a.createdAt) : 0));
  const countRole = (r: Role | '') => (users.data ?? []).filter((u) => !r || u.role === r).length;

  return (
    <>
      <PageHeader
        title="Utilisateurs"
        subtitle="Comptes des chefs de projet et des employés."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus size={17} aria-hidden /> Nouvel utilisateur
          </Button>
        }
      />
      <div className="row" style={{ marginBottom: 16 }}>
        <div className="input-icon" style={{ flex: '1 1 280px', maxWidth: 420 }}>
          <Search size={16} aria-hidden />
          <input className="input" type="search" placeholder="Nom, prénom ou e-mail…" aria-label="Rechercher un utilisateur" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="segmented" role="group" aria-label="Filtrer par rôle">
          {(['', 'CHEF_PROJET', 'EMPLOYE', 'ADMIN'] as const).map((r) => (
            <button key={r || 'all'} aria-pressed={roleFilter === r} onClick={() => setRoleFilter(r)}>
              {r ? ROLE_LABELS[r] : 'Tous'}
              {users.data ? <span className="segmented__count">{countRole(r)}</span> : null}
            </button>
          ))}
        </div>
        <select className="select" aria-label="Trier les utilisateurs" value={sort} style={{ width: 'auto' }} onChange={(e) => setParam('tri', e.target.value === 'nom' ? '' : e.target.value)}>
          <option value="nom">Trier par nom</option>
          <option value="recent">Ajoutés récemment</option>
        </select>
      </div>
      <section className="glass">
        {users.isPending ? (
          <LoadingRows />
        ) : users.isError ? (
          <ErrorState message={errorMessage(users.error)} onRetry={() => users.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={q || roleFilter ? 'Aucun utilisateur trouvé' : 'Aucun utilisateur'}
            text={q || roleFilter ? 'Modifiez la recherche ou le filtre.' : 'Créez les comptes des chefs de projet et des employés.'}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Nom</th>
                  <th scope="col">E-mail</th>
                  <th scope="col">Rôle</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        <span className="avatar avatar--sm" aria-hidden>
                          {initials(u)}
                        </span>
                        <span className="cell-title">{fullName(u)}</span>
                        {u.id === me?.id ? <span className="xsmall muted">(vous)</span> : null}
                      </div>
                    </td>
                    <td style={{ overflowWrap: 'anywhere' }}>{u.email}</td>
                    <td>
                      <Badge tone={roleTone[u.role]}>{ROLE_LABELS[u.role]}</Badge>
                    </td>
                    <td className="cell-actions">
                      {u.role === 'ADMIN' ? (
                        <span className="xsmall muted" title="Les comptes administrateurs se gèrent avec le script d’installation.">
                          Géré par script
                        </span>
                      ) : (
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 4, flexWrap: 'nowrap' }}>
                          <Button variant="ghost" icon size="sm" onClick={() => setEditing(u)} aria-label={`Modifier ${fullName(u)}`}>
                            <Pencil size={15} />
                          </Button>
                          <Button variant="ghost" icon size="sm" onClick={() => setDeleting(u)} aria-label={`Supprimer ${fullName(u)}`}>
                            <Trash2 size={15} />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {creating ? <UserFormModal onClose={() => setCreating(false)} /> : null}
      {editing ? <UserFormModal user={editing} onClose={() => setEditing(null)} /> : null}
      {deleting ? <DeleteUserFlow user={deleting} onClose={() => setDeleting(null)} /> : null}
    </>
  );
}
