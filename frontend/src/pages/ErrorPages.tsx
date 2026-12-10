import { Link } from 'react-router-dom';
import { Compass, ShieldAlert } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { homeFor } from '../auth/guards';
import { EmptyState } from '../components/Feedback';

function HomeLink() {
  const { user } = useAuth();
  return (
    <Link className="btn btn--primary" to={user ? homeFor(user.role) : '/connexion'}>
      Revenir à l’accueil
    </Link>
  );
}

export function ForbiddenPage() {
  return (
    <div className="glass" style={{ marginTop: 24 }}>
      <EmptyState
        icon={<ShieldAlert size={26} />}
        title="Accès non autorisé"
        text="Votre rôle ne permet pas d’accéder à cette page. Si vous pensez qu’il s’agit d’une erreur, contactez l’administrateur."
        action={<HomeLink />}
      />
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="glass" style={{ marginTop: 24 }}>
      <EmptyState icon={<Compass size={26} />} title="Page introuvable" text="Cette adresse n’existe pas ou n’est plus disponible." action={<HomeLink />} />
    </div>
  );
}
