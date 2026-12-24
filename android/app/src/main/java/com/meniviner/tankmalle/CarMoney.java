package com.meniviner.tankmalle;

import java.util.Locale;

/** Native counterpart to format.ts price(): two decimals and a narrow no-break space. */
final class CarMoney {
    private CarMoney() {}
    static String price(double perLiter) {
        return String.format(Locale.ROOT,"%.2f\u202f₪",perLiter);
    }
}
