package com.meniviner.tankmalle;

import android.content.Context;
import android.graphics.*;
import android.text.*;
import androidx.car.app.model.*;
import androidx.core.graphics.drawable.IconCompat;
import java.util.Locale;
import org.json.JSONArray;

final class CarBitmapIconFactory {
    static final int GOLD = 0xfff5c518;
    private static CarIcon original(Bitmap bitmap) {
        return CarIcon.createOriginalIcon(IconCompat.createWithBitmap(bitmap));
    }
    static CarIcon gauge(double percent) {
        int level = (int)Math.round(Math.max(0,Math.min(100,percent)));
        Bitmap bitmap = Bitmap.createBitmap(160,160,Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bitmap);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0xff121212);
        c.drawCircle(80,80,80,p);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(13);
        p.setColor(0xff484848);
        c.drawCircle(80,80,68,p);
        p.setColor(GOLD);
        c.drawArc(12,12,148,148,-90,level*3.6f,false,p);
        p.setStyle(Paint.Style.FILL);
        p.setTextAlign(Paint.Align.CENTER);
        p.setTypeface(Typeface.DEFAULT_BOLD);
        p.setTextSize(40);
        c.drawText(level+"%",80,80-(p.ascent()+p.descent())/2,p);
        return original(bitmap);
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
    static CarIcon breakdown(JSONArray values) {
        if (values == null || values.length()!=3) return null;
        double total=0;
        for(int i=0;i<3;i++) total+=Math.max(0,values.optDouble(i));
        if (!Double.isFinite(total) || total<=0) return null;
        Bitmap bitmap=Bitmap.createBitmap(192,64,Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(bitmap);
        Paint p=new Paint();
        int[] colors={GOLD,0xff51ceb1,0xff788de7};
        float x=0;
        for(int i=0;i<3;i++){
            float end=x+(float)(192*Math.max(0,values.optDouble(i))/total);
            p.setColor(colors[i]);
            c.drawRect(x,16,end,48,p);
            x=end;
        }
        return original(bitmap);
    }
    static CharSequence highlight(String text) {
        SpannableString result=new SpannableString(text);
        var numbers=java.util.regex.Pattern.compile("[0-9]+(?:[.,][0-9]+)?(?:\\s*₪)?").matcher(text);
        if(numbers.find()) result.setSpan(ForegroundCarColorSpan.create(CarColor.PRIMARY),
                numbers.start(),numbers.end(),Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return result;
    }
}
