import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'custom.home': { paramsTuple?: []; params?: {} }
    'custom.contact': { paramsTuple?: []; params?: {} }
    'landing': { paramsTuple?: []; params?: {} }
    'pricing': { paramsTuple?: []; params?: {} }
    'path.home': { paramsTuple: [ParamValue]; params: {'tenantId': ParamValue} }
    'path.contact': { paramsTuple: [ParamValue]; params: {'tenantId': ParamValue} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'new_account.store': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'session.store': { paramsTuple?: []; params?: {} }
    'stripe.webhook': { paramsTuple?: []; params?: {} }
    'sites.index': { paramsTuple?: []; params?: {} }
    'sites.create': { paramsTuple?: []; params?: {} }
    'sites.store': { paramsTuple?: []; params?: {} }
    'sites.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'sites.activate': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'sites.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'subscription.show': { paramsTuple?: []; params?: {} }
    'subscription.store': { paramsTuple?: []; params?: {} }
    'subscription.portal': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'admin_session.create': { paramsTuple?: []; params?: {} }
    'admin_session.store': { paramsTuple?: []; params?: {} }
    'dashboard': { paramsTuple?: []; params?: {} }
    'tenant.list': { paramsTuple?: []; params?: {} }
    'tenant.create': { paramsTuple?: []; params?: {} }
    'tenant.store': { paramsTuple?: []; params?: {} }
    'tenant.activate': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tenant.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin_session.destroy': { paramsTuple?: []; params?: {} }
  }
  GET: {
    'custom.home': { paramsTuple?: []; params?: {} }
    'custom.contact': { paramsTuple?: []; params?: {} }
    'landing': { paramsTuple?: []; params?: {} }
    'pricing': { paramsTuple?: []; params?: {} }
    'path.home': { paramsTuple: [ParamValue]; params: {'tenantId': ParamValue} }
    'path.contact': { paramsTuple: [ParamValue]; params: {'tenantId': ParamValue} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'sites.index': { paramsTuple?: []; params?: {} }
    'sites.create': { paramsTuple?: []; params?: {} }
    'sites.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'subscription.show': { paramsTuple?: []; params?: {} }
    'admin_session.create': { paramsTuple?: []; params?: {} }
    'dashboard': { paramsTuple?: []; params?: {} }
    'tenant.list': { paramsTuple?: []; params?: {} }
    'tenant.create': { paramsTuple?: []; params?: {} }
  }
  HEAD: {
    'custom.home': { paramsTuple?: []; params?: {} }
    'custom.contact': { paramsTuple?: []; params?: {} }
    'landing': { paramsTuple?: []; params?: {} }
    'pricing': { paramsTuple?: []; params?: {} }
    'path.home': { paramsTuple: [ParamValue]; params: {'tenantId': ParamValue} }
    'path.contact': { paramsTuple: [ParamValue]; params: {'tenantId': ParamValue} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'sites.index': { paramsTuple?: []; params?: {} }
    'sites.create': { paramsTuple?: []; params?: {} }
    'sites.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'subscription.show': { paramsTuple?: []; params?: {} }
    'admin_session.create': { paramsTuple?: []; params?: {} }
    'dashboard': { paramsTuple?: []; params?: {} }
    'tenant.list': { paramsTuple?: []; params?: {} }
    'tenant.create': { paramsTuple?: []; params?: {} }
  }
  POST: {
    'new_account.store': { paramsTuple?: []; params?: {} }
    'session.store': { paramsTuple?: []; params?: {} }
    'stripe.webhook': { paramsTuple?: []; params?: {} }
    'sites.store': { paramsTuple?: []; params?: {} }
    'sites.activate': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'subscription.store': { paramsTuple?: []; params?: {} }
    'subscription.portal': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'admin_session.store': { paramsTuple?: []; params?: {} }
    'tenant.store': { paramsTuple?: []; params?: {} }
    'tenant.activate': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin_session.destroy': { paramsTuple?: []; params?: {} }
  }
  DELETE: {
    'sites.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tenant.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}