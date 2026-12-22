// Public display flags only; the Accounting standard selling price and checkout totals remain unchanged.
export const showStorefrontRrp = true;
export const showStorefrontGst = false; // Kialla Computers is not currently registered for GST.
export const samePrice = (a: unknown,b: unknown):boolean => {
 const x=Number(a),y=Number(b);
 return Number.isFinite(x)&&Number.isFinite(y)&&x>0&&y>0&&Math.round(x*100)===Math.round(y*100);
};
