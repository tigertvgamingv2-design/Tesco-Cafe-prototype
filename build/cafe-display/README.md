# Café Kitchen Display

A kitchen display for a busy café. One computer runs the server. Every other screen (tablet, monitor, laptop) on the same Wi-Fi opens it in a web browser, and all the screens share the same orders live.

## Start it

1. Double-click **Start Kitchen Display.bat**.
2. A black window opens and shows the addresses. The display also opens in the browser on this computer.
3. **Keep the black window open during service.** Closing it stops the server.

The first time it runs, Windows may ask whether to allow Node.js on the network. Tick **Private networks** and choose **Allow**, or the other screens won't connect.

It needs Node.js, which is already installed on this computer. To run it on another computer, install the LTS version from https://nodejs.org first.

## Connect the other screens

On each tablet or screen, open the browser and type the address the black window shows under "On other screens on the same Wi-Fi". It looks like `http://192.168.55.60:8080`. The address starting `192.168.` is usually the right one.

Then pick that screen's tab:

| Tab | Who uses it | What it shows |
|---|---|---|
| **BOH** | Kitchen | Food to make |
| **FOH** | Front counter | Drinks to make |
| **Food run** | Food runners | Food that's ready to take to tables |
| **Drinks run** | Drinks runners | Drinks that are ready to take to tables |

Each screen remembers its own tab, colours, text size and timers.

When the screens are connected, the top bar says **Screens linked · café server**.

## Self-order kiosk

Customers order themselves on a touchscreen, like a fast-food kiosk. Open the server address with **/order** on the end, for example `http://192.168.55.60:8080/order`. Put the browser in full screen with F11.

1. Touch to start, then **Eat in** or **Take away**.
2. Browse the menu by section and tap an item. Pick a choice if it has one (egg style, bap filling, peas) and how many, then **Add to order**.
3. Check the order, then for **Eat in** type the number of the table tracker they've taken.
4. They get an **order number**, and the screen resets for the next customer.

**Prices and cash:** the kiosk shows each item's price, extra charges on options (like oat milk +£0.40), a running total, and at the end "Please pay £X in cash at the counter". **Staff screens never show prices or takings.** The server doesn't send them to the kitchen, drinks or runner screens at all. Managers see the takings in the **Sales** tab of the menu editor.

**Payment:** the kiosk can't take card payment. As soon as an order is placed it goes straight to the BOH and FOH screens, and the customer pays in cash at the counter.

**Photos:** each menu card shows a coloured icon until you add a photo for it.
1. Get photos you're allowed to use: your own, or official ones from your manager or Tesco.
2. Save them into the **photos-inbox** folder. Any name containing the dish works, for example `Tesco-Cafe-The-Big-Breakfast.jpg` or `latte.png`. jpg, png and webp are all fine.
3. Double-click **Add Photos.bat**. It matches each picture to its menu item, puts it in `public/images`, and lists anything it couldn't match so you can rename it.
4. Reload the kiosk screen. Wide photos (about 800 × 500) look best.

The kiosk starts with free stand-in photos from Pexels (allowed under the Pexels licence). They're generic, not your café's own dishes. Where each one came from is in `public/images/PHOTO-CREDITS.txt`. To replace one with your own photo, put yours in `photos-inbox` and run **Add Photos.bat**. It replaces the stand-in automatically.

Pictures it has used are moved to `photos-inbox/done`. To replace a photo, add a new one with the same dish name and run it again. The exact name for every item is in `public/images/FILENAMES.txt`.

Other things to know:
- Items marked **Out of stock** on any kitchen screen show as **Sold out** on the kiosk straight away. If one sells out while a customer is ordering, it's taken off their order and they're told.
- If nobody touches the screen for 75 seconds, it asks "Are you still there?" and then clears the order for the next customer.
- If it can't reach the server, it shows **Ordering paused** and asks customers to order at the counter.
- Order numbers come from the server, so two kiosks never give out the same number.

## Manager PIN

The manager PIN protects **Setup**, **Out of stock** and **Clear service** on the kitchen screens, and the **menu editor**. Once a screen is unlocked it stays unlocked for 5 minutes. After 5 wrong PINs in a minute, PIN entry is locked for a minute. The PIN is stored scrambled in `data/manager-pin.json`. Change it in the menu editor under **Manager PIN**. If it's ever forgotten, delete `data/manager-pin.json` and restart the server, and the next manager sets a new one.

## Menu editor (managers)

Open the server address with **/manage** on the end, for example `http://192.168.55.60:8080/manage`, or use **Setup → Open the menu editor** on a kitchen screen. Enter the manager PIN.

- **Items:** add, rename or delete items. Set whether the kitchen or the drinks counter makes each one, its Vegetarian or Vegan label, its kiosk description and its choices (one question per line, options separated by `|`, for example `Poached | Fried | Scrambled`). Untick an item to hide it without deleting it, which suits seasonal items.
- **Sections:** the buttons down the side of the kiosk. Rename them, reorder them, choose a colour and icon, choose which items are in them, or hide them (for example **Festive specials** when the season ends).
- **Sales:** gross and net sales for **Today**, **Yesterday**, **This week**, **Last week**, **Last 7 days**, **Last 30 days**, **Last 12 months**, or any dates you choose. Weeks run **Monday to Sunday**. Any range over a week also shows **gross sales by week (Monday to Sunday)**, with part weeks at the edges labelled.
  - Totals: gross, net (ex VAT), VAT, orders, average order and days with sales.
  - **Gross sales by hour**, with a hover showing gross, net, orders and, over several days, the average per trading day.
  - **Gross sales by day**, or **by month** for ranges over 2 months.
  - Tables for hours, days or months, and items sold with gross and net.
  - **Download CSV** saves the lot for Excel.
  - Gross is what customers were asked to pay in cash for kiosk orders. **Net = gross without VAT**, using the VAT rate in the **Prices** tab (20% to start).
  - Sales are recorded the moment an order is placed, kept by UK day and hour in `data/sales/` for **400 days**, and aren't lost when the service is cleared. Only managers can see them.
- **Prices:** every item on one screen. Type a price (like `7.50`) and press Tab to the next one. Items without a price show no price on the kiosk and are flagged "priced at the counter".
- **Milk & sides:** lists of extra questions, ticked on for the items that should ask them.
  - **Milk** starts as Standard milk, Oat, Soya, Almond and Coconut, and is on for Latte, Cappuccino, Flat White, Mocha, Hot Chocolate and Chai Latte. Standard milk is already selected, so customers only tap to change it, and the drinks ticket only shows a line like "Milk: Oat" when it's changed.
  - **Side** starts empty. Type your sides, tick the dishes that come with one, and customers must choose.
  - Each option has its own **Extra £** box. Type the charge there, for example `0.40`, `.40` or `40p`, or leave it empty if it's free. Use **+ Add option**, **↑** and **✕** to add, reorder and remove options.
  - Add more lists with **+ Add list**, for example toast or bread choices.
- **Kids' meal deal:** type the sides, veggies and drinks, one per line. Kids' meal mains then ask the customer to choose one of each. The side and veggie go on the kitchen ticket, and the drink goes to the drinks screen. Leave a list empty to skip that step.
- **Kiosk:** switch the "Would you like a drink with that?" offer on or off, and change its wording.

Press **Save menu** and the kiosk and kitchen screens update straight away. The previous menu is kept in `data/archive/` each time. The starting menu is `public/menu-default.json`.

## New order sound

Every new order makes a **loud 1.5-second BEEEEEP** on the screen it arrives at. Each screen uses a slightly different pitch: BOH medium, FOH higher, Food run lower, Drinks run highest.

- **Tap Sound once on each screen after opening it.** Browsers only allow sound after someone has touched the page. Turning it on plays the beep once as a test.
- The beep plays at full volume within the page. How loud it actually is depends on the device's own volume, so **turn the tablet or PC volume right up** and keep it off silent.
- A screen only beeps for orders that have something for it. A drinks-only order doesn't beep on BOH.

## During service

- **Bump:** the tick button on a ticket, the big Bump button, Enter, or swipe the ticket right.
- **Recall:** brings back a ticket bumped by mistake. R brings back the last one.
- **Priority (P):** turns the ticket purple and moves it to the front.
- **Hold / Fire (H):** pauses a ticket and its timer until you fire it.
- **Remake (M):** sends chosen items back to be made again as a priority ticket.
- **Find (F):** search by table, ticket or tracker number.
- **Out of stock (O):** marks an item OUT on every screen.
- **Report:** times, slow and late orders, busiest 15 minutes and top sellers for the service.

## Demo orders

To try it out, open **Setup → Load demo orders** on one screen, or turn on **Feed** on **one screen only** to keep adding example orders.

## Saving and clearing

- Each order is saved as its own small file in `data/orders/` as it changes, so a bump only rewrites that one order. Nothing is lost if the server is restarted.
- Out-of-stock items are saved in `data/out.json`.
- **Setup → Clear service** empties every screen at the end of the day. The day's order files are moved into `data/archive/service_<date>/` first.
- Clear the service at the end of each day. Screens only draw the tickets that fit, but finished orders still count towards the report until you clear.

## Things to know

- Orders are made-up examples. It isn't connected to the tills, so real orders don't come in by themselves.
- Anyone on the same Wi-Fi who knows the address can open it. There is no password.
- Get your manager's (and IT's, if needed) OK before using it on Tesco equipment or the store network.
- If the black window says the port is in use, the display is already running in another window.

## Folder contents

| File | What it is |
|---|---|
| `Start Kitchen Display.bat` | Starts the server |
| `server.js` | The server (no extra installs needed) |
| `public/index.html` | The kitchen display page |
| `public/order.html` | The customer self-order kiosk (open with /order) |
| `public/manage.html` | The menu editor for managers (open with /manage) |
| `public/menu-default.json` | The starting menu, used until a manager saves changes |
| `data/menu.json` | The menu as edited by managers |
| `data/manager-pin.json` | The manager PIN, stored scrambled |
| `public/fonts/` | Fonts, so it looks right without internet |
| `data/orders/` | One file per open or finished order in the current service |
| `data/archive/` | Past services, one folder each |
