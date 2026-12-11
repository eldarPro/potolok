import React from 'react';
import { Redirect, Route } from 'react-router-dom';
import { IonApp, IonRouterOutlet, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { LanguageProvider } from './lib/i18n';
import { DialogProvider } from './components/Dialogs';
import NumPad from './components/NumPad';
import AuthProvider from './components/AuthProvider';
import SyncProvider from './components/SyncProvider';
import BillingProvider from './components/BillingProvider';

import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
import './theme/variables.css';
import './theme/global.css';

import Tabs from './pages/Tabs';
import ProjectDetail from './pages/ProjectDetail';
import RoomEditor from './pages/RoomEditor';
import RoomVisualize from './pages/RoomVisualize';
import FittingVisualize from './pages/FittingVisualize';
import Summary from './pages/Summary';
import ProjectPrices from './pages/ProjectPrices';
import CatalogList from './pages/price-list/CatalogList';
import CatalogForm from './pages/price-list/CatalogForm';
import LightingList from './pages/price-list/LightingList';
import LightingForm from './pages/price-list/LightingForm';
import ServiceList from './pages/price-list/ServiceList';
import ServiceForm from './pages/price-list/ServiceForm';
import AccessoryList from './pages/price-list/AccessoryList';
import AccessoryForm from './pages/price-list/AccessoryForm';
import NicheList from './pages/price-list/NicheList';
import NicheForm from './pages/price-list/NicheForm';
import InsertList from './pages/price-list/InsertList';
import InsertForm from './pages/price-list/InsertForm';
import './theme/responsive.css';

setupIonicReact();

const App: React.FC = () => (
  <LanguageProvider>
  <DialogProvider>
  <IonApp>
    <AuthProvider>
    <SyncProvider>
    <BillingProvider>
    <IonReactRouter basename={import.meta.env.BASE_URL}>
      <IonRouterOutlet>
        <Route exact path="/" render={() => <Redirect to="/tabs/projects" />} />
        <Route path="/tabs" component={Tabs} />
        <Redirect exact from="/new-project" to="/" />
        <Route exact path="/project/:projectId/room/:roomId" component={RoomEditor} />
        <Route exact path="/project/:projectId/room/:roomId/visualize" component={RoomVisualize} />
        <Route exact path="/fitting/:id" component={FittingVisualize} />
        <Route exact path="/project/:id/summary" component={Summary} />
        <Route exact path="/project/:id/prices" component={ProjectPrices} />
        <Route exact path="/project/:id" component={ProjectDetail} />

        <Route exact path="/price-list/fabrics" render={p => <CatalogList {...p} category="fabrics" />} />
        <Route exact path="/price-list/fabrics/new" render={p => <CatalogForm {...p} category="fabrics" />} />
        <Route exact path="/price-list/fabrics/:id/edit" render={p => <CatalogForm {...p} category="fabrics" />} />

        <Route exact path="/price-list/profiles" render={p => <CatalogList {...p} category="profiles" />} />
        <Route exact path="/price-list/profiles/new" render={p => <CatalogForm {...p} category="profiles" />} />
        <Route exact path="/price-list/profiles/:id/edit" render={p => <CatalogForm {...p} category="profiles" />} />

        <Route exact path="/price-list/lightings" component={LightingList} />
        <Route exact path="/price-list/lightings/new" component={LightingForm} />
        <Route exact path="/price-list/lightings/:id/edit" component={LightingForm} />

        <Route exact path="/price-list/services" component={ServiceList} />
        <Route exact path="/price-list/services/new" component={ServiceForm} />
        <Route exact path="/price-list/services/:id/edit" component={ServiceForm} />

        <Route exact path="/price-list/accessories" component={AccessoryList} />
        <Route exact path="/price-list/accessories/new" component={AccessoryForm} />
        <Route exact path="/price-list/accessories/:id/edit" component={AccessoryForm} />

        <Route exact path="/price-list/niches" component={NicheList} />
        <Route exact path="/price-list/niches/new" component={NicheForm} />
        <Route exact path="/price-list/niches/:id/edit" component={NicheForm} />

        <Route exact path="/price-list/inserts" component={InsertList} />
        <Route exact path="/price-list/inserts/new" component={InsertForm} />
        <Route exact path="/price-list/inserts/:id/edit" component={InsertForm} />
      </IonRouterOutlet>
    </IonReactRouter>
    </BillingProvider>
    </SyncProvider>
    </AuthProvider>
    <NumPad />
  </IonApp>
  </DialogProvider>
  </LanguageProvider>
);

export default App;
