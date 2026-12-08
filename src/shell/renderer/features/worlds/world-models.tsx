import { getNimiShell } from '@nimiplatform/app-shell';
import { useTranslation } from 'react-i18next';
import { Button } from '@nimiplatform/kit/ui';

// @nimi-authority: rule.realm-world-studio.runtime-ai.r002
export function WorldModelsPage() {
  const { t } = useTranslation();
  return (
    <div className="studio-page studio-settings">
      <header className="studio-page-title">
        <div>
          <h1>{t('studio.modelsTitle')}</h1>
          <p>{t('studio.modelsHint')}</p>
        </div>
      </header>
      <div className="studio-collection__tools">
        <nimi-model-pill slot-id="main" />
        <Button
          tone="primary"
          onClick={() => {
            getNimiShell()?.openModelDrawer('main');
          }}
        >
          {t('studio.modelSettings')}
        </Button>
      </div>
    </div>
  );
}
