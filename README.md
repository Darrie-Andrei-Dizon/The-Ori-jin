# ORIJIN – Shop Guide for Jin

This is your online pastry shop. Customers see your menu on the website. You run everything from one Google Sheet. You don't need to touch any code or this GitHub page.

| | Link |
| --- | --- |
| **Your website** | https://darrie-andrei-dizon.github.io/The-Ori-jin/ |
| **Your shop Sheet** | The Google Sheet the team shared with you. Find it in [Google Drive](https://drive.google.com) under **Shared with me**. |

Anything you change in the Sheet shows on the website the next time a customer opens or refreshes the page. There's no save or publish button: Google Sheets saves by itself.

The Sheet has five tabs at the bottom:

- **Dashboard** is your overview: payment proofs to check, what to bake each day, and every order by status.
- **Products** is your menu. Hover over a column title for tips.
- **Orders** is where customer orders arrive. The Status cell changes color as the order moves along.
- **Settings** holds your delivery fee, dates and payment instructions. Edit the yellow **Value** cells; the gray column explains each one.
- **How to use** is a one-page guide. You can also open it from **ORIJIN → Open the guide**.

---

## Before you open the shop

The website is showing sample content right now. Replace it first:

- [ ] Put your real **prices** in **Products**.
- [ ] Replace "Replace with a short description." and the sample **ingredients** for each product.
- [ ] Add **calories, protein, carbs and fat**, or leave them at 0 if you don't know them.
- [ ] Add your own **photos** (see [Add or change a photo](#add-or-change-a-photo)).
- [ ] Add the rest of your menu.
- [ ] In **Settings**, put your real GCash or Maya number in `PAYMENT_INSTRUCTIONS`.
- [ ] In **Settings**, put your email in `NOTIFY_EMAIL` so you get an email for every new order.
- [ ] Check that `DELIVERY_FEE` (currently ₱80) is right.

---

## Updating your menu

Everything below happens in the **Products** tab. Not sure what goes in a column? Hover your mouse over the column title and a note pops up. You can also open the **ORIJIN** menu at the top of the Sheet and choose **How to edit the menu**.

### Change a price, description or ingredients

1. Click the cell you want to change.
2. Type the new text or number and press **Enter**.

For prices, type the number only (for example `85`, not `₱85`).

### Add a new product

1. Click **ORIJIN → Add a new product**. A new row appears with an ID already filled in.
2. Type the **Name**, then pick a **Category** and type the **Price**.
3. Fill in the **Short Description**, **Ingredients** and **Photo 1**.

You can also just type a name in the first empty row. The ID fills in by itself.

### Add or change a photo

1. Upload the photo to your [Google Drive](https://drive.google.com).
2. Right-click the photo, then choose **Share → Copy link**.
3. Paste the link into **Photo 1** for that product. **Photo 2** and **Photo 3** are optional extra photos customers can flip through.
4. Click **ORIJIN → Make product photos viewable on the website**.

Step 4 lets customers see the photo. Without it, the photo shows as blank. Square or landscape photos look best.

### Set how many you have

Type how many you can sell in **Quantity Available** (for example `12`). It goes down by itself with every order and goes back up if you set an order to **Cancelled**. Customers can't order more than what's left.

The **Stock** badge follows the quantity by itself: **Sold out** at 0, **Low stock** at 5 or fewer (change this with `LOW_STOCK_AT` in Settings), **In stock** otherwise. Leave **Quantity Available** blank if you don't want a limit.

### Mark something as sold out

Set **Stock** to **Sold out**, or set **Quantity Available** to `0`. The product stays on the menu so customers know it exists, but they can't add it to their cart.

### Take a product off the website

Tick the **Hidden** box. To bring it back, untick it. Don't delete the row, because old orders still refer to it.

### Choose what shows on the home page

Tick **Featured on Home** for up to 3 products. They appear under "Fresh from the oven."

### Add a new category

Type the new category name in the **Category** column (for example `Pies`). It appears as a filter button on the menu page by itself. The four home page tiles stay as Bread, Cookies, Cakes and More.

### What each column means

| Column | What to put in it |
| --- | --- |
| **ID** | Filled in for you. Don't change it. |
| **Name** | The product name customers see |
| **Category** | Bread, Cookies, Cakes, More, or a new one |
| **Price (PHP)** | Numbers only, for example `85` |
| **Stock** | In stock, Low stock or Sold out (follows Quantity Available when it's filled in) |
| **Quantity Available** | How many you can still sell; blank = no limit |
| **Short Description** | One or two sentences about the product |
| **Ingredients** | Separated by commas: `flour, butter, eggs` |
| **Calories, Protein, Carbs, Fat** | Per piece. Leave 0 if unknown |
| **Photo 1, 2, 3** | Google Drive photo links |
| **Featured on Home** | Tick to show on the home page |
| **Hidden** | Tick to hide from the website |

---

## Handling orders

1. A customer places an order and picks a pick-up or delivery **date**. It appears as a new row in the **Orders** tab, you get an email (if `NOTIFY_EMAIL` is set), and the customer gets an email with their order number, for example **OJ00001**.
2. The customer pays using your `PAYMENT_INSTRUCTIONS`, then adds their **reference number** and **screenshot**, either at checkout or later on the tracking page. They appear in the order's **Payment Ref** and **Payment Proof** columns; click the Payment Proof link to see the screenshot (it's saved in a private Google Drive folder called *ORIJIN Payment Proofs* that only you can open). Check the amount against **Total (PHP)** in your GCash.
3. You move the order along by changing the **Status** dropdown. The time stamps fill in by themselves, and the customer sees each step when they track their order.
4. To tell the customer, click any cell in the order's row, then **ORIJIN → Email the customer of the selected order**. You'll see who it goes to and the message; nothing is sent until you click **Yes**. **Last Emailed Status** shows what you last told them.

| Change Status to… | When |
| --- | --- |
| **For Payment** | Set by itself for every new order |
| **For Baking** | After you've received their payment |
| **For Delivery / Ready for Pickup** | When it's baked and packed |
| **Delivered / Picked Up** | When the customer has it |
| **Cancelled** | If the order won't go ahead |

Customers track an order on the home page under **Where's my order?** with their order number and email. **Customer Notes** shows anything the customer wrote at checkout (a message for the box, allergies, a pick-up time). The **Internal Notes** column is only for you; customers never see it.

### Your dashboard

The **Dashboard** tab shows all orders **grouped by status**, and a **To bake by date** list: for each pick-up or delivery date, how many of each product you need. It updates by itself when an order comes in or you change a status; to update it any time, use **ORIJIN → Refresh dashboard**. Don't type in the Dashboard tab, because it's rebuilt each time.

---

## What customers see

- The bar at the top of every page shows your next bake day from `FULFILLMENT_DATES` and counts down to the cut-off, so keep those dates up to date.
- At checkout and on the confirmation page there are **Copy GCash number** and **Copy amount** buttons. They use the first mobile number in `PAYMENT_INSTRUCTIONS`, so keep your GCash number written there (e.g. `0917 123 4567`).
- Product pages have a **Share** button and an **Ask about this bake** button that opens your Facebook page.

---

## Shop settings

In the **Settings** tab, edit the yellow **Value** column only. The **What it does** column repeats these notes:

| Key | What it does |
| --- | --- |
| `SHOP_NAME` | Your shop name in customer emails |
| `DELIVERY_FEE` | Added to delivery orders, in pesos. Pick-up orders have no fee |
| `LOW_STOCK_AT` | A product shows **Low stock** when its quantity is at or below this number (default 5) |
| `FULFILLMENT_DATES` | The dates customers can choose, e.g. `2026-12-10, 2026-12-12`. Leave blank to allow every day for the next `BOOKING_DAYS_AHEAD` days |
| `BOOKING_DAYS_AHEAD` | How far ahead customers can book when `FULFILLMENT_DATES` is blank (default 14) |
| `CUTOFF_HOURS` | Preorder cut-off: orders for a date close this many hours before that day starts (default 24) |
| `NOTIFY_EMAIL` | Where new-order emails go. Leave it blank to turn them off |
| `PAYMENT_INSTRUCTIONS` | How customers should pay you, shown in their confirmation email |

---

## Using your phone

You can update prices, stock, descriptions and order statuses from the **Google Sheets app** on your phone, and dropdowns and checkboxes work there too. The **ORIJIN** menu only shows up on a computer, so add new products and make photos viewable from a laptop.

---

## Do's and don'ts

- **Do** use **Hidden** or **Sold out** instead of deleting products.
- **Do** type prices as plain numbers.
- **Don't** change the **ID** column or the column titles in the top row.
- **Don't** rename the **Products**, **Orders** or **Settings** tabs.
- **Don't** edit the Apps Script code (Extensions → Apps Script). Ask the team instead.

---

## Something not right?

| Problem | Try this |
| --- | --- |
| My change isn't on the website | Refresh the website page. If it still doesn't show, click **ORIJIN → Update the website now** and refresh again. |
| A photo shows blank | Click **ORIJIN → Make product photos viewable on the website**. Also check that the link in **Photo 1** is a Google Drive link. |
| I can't see the ORIJIN menu | Refresh the Sheet and wait a few seconds. It only appears on a computer, not the phone app. |
| Google says "This app isn't verified" | This is normal for your own shop tools. Click **Advanced → Go to… (unsafe) → Allow**. It only asks once. |
| A product disappeared | Check that **Hidden** isn't ticked and that the row has both an **ID** and a **Name**. |
| A customer can't order an item | Check that **Stock** isn't **Sold out** and that it has a **Price**. |
| The website won't load at all | Contact the team. |

---

**Need help?** Contact the ORIJIN dev team. Technical notes for the team are in the [developer guide](backend/README.md).
