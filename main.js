const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const PosDatabase = require('./database/db');
const LicenseManager = require('./license');

let mainWindow;
let posDb;
let licenseManager;
let currentUser = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: 'نظام إدارة المبيعات والمخازن ونقاط البيع',
    icon: path.join(__dirname, 'assets', 'icon.svg'),
    backgroundColor: '#e8f1fb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
}

function registerIpcHandlers() {
  ipcMain.handle('auth:login', (_, username, password) => {
    const res = posDb.login(username, password);
    if (res.ok) currentUser = res.user;
    return res;
  });
  ipcMain.handle('auth:logout', () => { currentUser = null; return { ok: true }; });
  ipcMain.handle('users:list', () => posDb.listUsers());
  ipcMain.handle('users:save', (_, data) => posDb.saveUser(data, currentUser));

  ipcMain.handle('settings:get', () => posDb.getSettings());
  ipcMain.handle('settings:save', (_, data) => posDb.saveSettings(data, currentUser));

  ipcMain.handle('categories:list', () => posDb.listCategories());
  ipcMain.handle('categories:save', (_, name, desc) => posDb.saveCategory(name, desc));
  ipcMain.handle('warehouses:list', () => posDb.listWarehouses());
  ipcMain.handle('warehouses:save', (_, data) => posDb.saveWarehouse(data));

  ipcMain.handle('products:list', (_, filters) => posDb.listProducts(filters));
  ipcMain.handle('products:save', (_, data) => posDb.saveProduct(data, currentUser));
  ipcMain.handle('products:upsert', (_, data) => posDb.upsertProduct(data, currentUser));
  ipcMain.handle('products:delete', (_, id) => posDb.deleteProduct(id, currentUser));
  ipcMain.handle('db:reset', () => posDb.resetDatabase(currentUser));
  ipcMain.handle('license:status', () => licenseManager.getStatus());
  ipcMain.handle('license:activate', (_, key) => licenseManager.activate(key));

  ipcMain.handle('inventory:adjust', (_, data) => posDb.adjustStock(data, currentUser));
  ipcMain.handle('inventory:movements', (_, limit) => posDb.listStockMovements(limit));

  ipcMain.handle('sales:create', (_, data) => posDb.createSale(data, currentUser));
  ipcMain.handle('sales:list', (_, filters) => posDb.listSales(filters));
  ipcMain.handle('sales:get', (_, id) => posDb.getSaleById(id));
  ipcMain.handle('sales:void', (_, id) => posDb.voidSale(id, currentUser));

  ipcMain.handle('held:list', () => posDb.listHeldSales());
  ipcMain.handle('held:save', (_, data) => posDb.saveHeldSale(data));
  ipcMain.handle('held:delete', (_, id) => posDb.deleteHeldSale(id));

  ipcMain.handle('suppliers:list', () => posDb.listSuppliers());
  ipcMain.handle('suppliers:save', (_, data) => posDb.saveSupplier(data, currentUser));
  ipcMain.handle('purchases:create', (_, data) => posDb.createPurchase(data, currentUser));
  ipcMain.handle('purchases:list', () => posDb.listPurchases());

  ipcMain.handle('customers:list', () => posDb.listCustomers());
  ipcMain.handle('customers:save', (_, data) => posDb.saveCustomer(data, currentUser));
  ipcMain.handle('payments:record', (_, data) => posDb.recordPayment(data, currentUser));
  ipcMain.handle('payments:list', (_, partyType, partyId) => posDb.listPayments(partyType, partyId));

  ipcMain.handle('expenses:list', () => posDb.listExpenses());
  ipcMain.handle('expenses:save', (_, data) => posDb.saveExpense(data, currentUser));
  ipcMain.handle('revenues:list', () => posDb.listRevenues());
  ipcMain.handle('revenues:save', (_, data) => posDb.saveRevenue(data, currentUser));

  ipcMain.handle('dashboard:get', () => posDb.getDashboard());
  ipcMain.handle('audit:list', (_, limit) => posDb.listAuditLogs(limit));

  ipcMain.handle('backup:create', async () => {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'حفظ النسخة الاحتياطية لقاعدة البيانات',
      defaultPath: `pos_backup_${new Date().toISOString().slice(0, 10)}.sqlite`,
      filters: [{ name: 'SQLite Database', extensions: ['sqlite', 'db'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    return posDb.createBackup(res.filePath);
  });

  ipcMain.handle('backup:restore', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر ملف النسخة الاحتياطية',
      properties: ['openFile'],
      filters: [{ name: 'SQLite Database', extensions: ['sqlite', 'db'] }]
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    return posDb.restoreBackup(res.filePaths[0]);
  });

  ipcMain.handle('print:pdf', async () => {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'حفظ بصيغة PDF',
      defaultPath: `document_${new Date().toISOString().slice(0, 10)}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    const data = await mainWindow.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 }
    });
    require('fs').writeFileSync(res.filePath, data);
    return { ok: true, path: res.filePath };
  });

  ipcMain.handle('app:quit', () => app.quit());
}

app.whenReady().then(async () => {
  licenseManager = new LicenseManager(app.getPath('userData'));
  posDb = new PosDatabase(app.getPath('userData'));
  await posDb.init();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', async () => {
  try {
    const settings = posDb?.getSettings();
    if (settings?.auto_backup === '1') {
      await posDb.createBackup();
    }
  } catch (_) {}
  posDb?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
