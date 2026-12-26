package com.meniviner.tankmalle;

import android.content.Context;
import android.graphics.*;
import androidx.car.app.model.*;
import androidx.core.graphics.drawable.IconCompat;
import java.util.Locale;

final class CarBitmapIconFactory {
    static final int GOLD = 0xfff5c518;
    private static CarIcon original(Bitmap bitmap) {
        return CarIcon.createOriginalIcon(IconCompat.createWithBitmap(bitmap));
    }
    static CarIcon logo(Context context, CarStations.Station s) {
        String name = (s.brand().isEmpty() ? s.name() : s.brand()).toLowerCase(Locale.ROOT);
        int id = name.contains("סונול") || name.contains("sonol") ? R.drawable.car_sonol :
                name.matches("^דלק(?:\\s.*)?") || name.contains("delek") ? R.drawable.car_delek :
                name.contains("פז") || name.contains("paz") ? R.drawable.car_paz :
                name.matches(".*(?<![א-תa-z])(טן|ten)(?![א-תa-z]).*") ? R.drawable.car_ten : 0;
        if (id == 0) return new CarIcon.Builder(IconCompat.createWithResource(context,R.drawable.ic_car_pump)).build();
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inScaled = false;
        return original(BitmapFactory.decodeResource(context.getResources(),id,options));
    }
}
