const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('posAPI', {
  isElectron: true,
  login: (u, p) => ipcRenderer.invoke('auth:login', u, p),
  logout: () => ipcRenderer.invoke('auth:logout'),
  listUsers: () => ipcRenderer.invoke('users:list'),
  saveUser: (d) => ipcRenderer.invoke('users:save', d),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (d) => ipcRenderer.invoke('settings:save', d),

  listCategories: () => ipcRenderer.invoke('categories:list'),
  saveCategory: (n, d) => ipcRenderer.invoke('categories:save', n, d),
  listWarehouses: () => ipcRenderer.invoke('warehouses:list'),
  saveWarehouse: (d) => ipcRenderer.invoke('warehouses:save', d),

  listProducts: (f) => ipcRenderer.invoke('products:list', f),
  saveProduct: (d) => ipcRenderer.invoke('products:save', d),
  upsertProduct: (d) => ipcRenderer.invoke('products:upsert', d),
  deleteProduct: (id) => ipcRenderer.invoke('products:delete', id),
  resetDatabase: () => ipcRenderer.invoke('db:reset'),
  getLicenseStatus: () => ipcRenderer.invoke('license:status'),
  activateLicense: (key) => ipcRenderer.invoke('license:activate', key),

  adjustStock: (d) => ipcRenderer.invoke('inventory:adjust', d),
  listStockMovements: (l) => ipcRenderer.invoke('inventory:movements', l),

  createSale: (d) => ipcRenderer.invoke('sales:create', d),
  listSales: (f) => ipcRenderer.invoke('sales:list', f),
  getSale: (id) => ipcRenderer.invoke('sales:get', id),
  voidSale: (id) => ipcRenderer.invoke('sales:void', id),

  listHeldSales: () => ipcRenderer.invoke('held:list'),
  saveHeldSale: (d) => ipcRenderer.invoke('held:save', d),
  deleteHeldSale: (id) => ipcRenderer.invoke('held:delete', id),

  listSuppliers: () => ipcRenderer.invoke('suppliers:list'),
  saveSupplier: (d) => ipcRenderer.invoke('suppliers:save', d),
  createPurchase: (d) => ipcRenderer.invoke('purchases:create', d),
  listPurchases: () => ipcRenderer.invoke('purchases:list'),

  listCustomers: () => ipcRenderer.invoke('customers:list'),
  saveCustomer: (d) => ipcRenderer.invoke('customers:save', d),
  recordPayment: (d) => ipcRenderer.invoke('payments:record', d),
  listPayments: (t, id) => ipcRenderer.invoke('payments:list', t, id),

  listExpenses: () => ipcRenderer.invoke('expenses:list'),
  saveExpense: (d) => ipcRenderer.invoke('expenses:save', d),
  listRevenues: () => ipcRenderer.invoke('revenues:list'),
  saveRevenue: (d) => ipcRenderer.invoke('revenues:save', d),

  getDashboard: () => ipcRenderer.invoke('dashboard:get'),
  listAuditLogs: (l) => ipcRenderer.invoke('audit:list', l),

  createBackup: () => ipcRenderer.invoke('backup:create'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  printPDF: () => ipcRenderer.invoke('print:pdf'),
  quit: () => ipcRenderer.invoke('app:quit')
});
