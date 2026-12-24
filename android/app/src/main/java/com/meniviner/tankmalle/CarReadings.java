package com.meniviner.tankmalle;

import androidx.car.app.CarContext;
import androidx.car.app.hardware.CarHardwareManager;
import androidx.car.app.hardware.common.*;
import androidx.car.app.hardware.info.*;
import androidx.core.content.ContextCompat;

/** Session-only readings. A missing permission or property must not disable the other sensor. */
final class CarReadings {
    static java.util.List<String> missing(CarContext context) {
        var missing = new java.util.ArrayList<String>();
        for(String permission : new String[]{"com.google.android.gms.permission.CAR_FUEL","com.google.android.gms.permission.CAR_MILEAGE"})
            if(ContextCompat.checkSelfPermission(context,permission)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
                missing.add(permission);
        return missing;
    }
    private int generation;
    private CarInfo info;
    private OnCarDataAvailableListener<EnergyLevel> energy;
    private OnCarDataAvailableListener<Mileage> mileage;
    Float fuel, rangeMeters, odometer;
    private static Float read(CarValue<Float> value) {
        Float n=value.getValue();
        return value.getStatus()==CarValue.STATUS_SUCCESS && n!=null && Float.isFinite(n) && n>=0 ? n : null;
    }
    void updateEnergy(EnergyLevel e) {
        fuel=read(e.getFuelPercent());
        if(fuel!=null && fuel>100) fuel=null;
        Float meters=read(e.getRangeRemainingMeters());
        rangeMeters=meters!=null && meters>0 ? meters : null;
    }
    void start(CarContext context,Runnable refresh) {
        stop(); // Retrying after a permission grant must not duplicate subscriptions.
        int current=++generation;
        var executor=ContextCompat.getMainExecutor(context);
        try { info=context.getCarService(CarHardwareManager.class).getCarInfo(); }
        catch(RuntimeException unavailable){ return; }
        try {
            energy=e->{
                if(current!=generation) return;
                updateEnergy(e);
                refresh.run();
            };
            info.addEnergyLevelListener(executor,energy);
        } catch(RuntimeException unavailable){ energy=null; }
        try {
            mileage=m->{ if(current!=generation) return; odometer=read(m.getOdometerInKilometers()); refresh.run(); };
            info.addMileageListener(executor,mileage);
        } catch(RuntimeException unavailable){ mileage=null; }
    }
    void stop() {
        generation++;
        try { if(energy!=null) info.removeEnergyLevelListener(energy); } catch(RuntimeException ignored){}
        try { if(mileage!=null) info.removeMileageListener(mileage); } catch(RuntimeException ignored){}
        energy=null; mileage=null; info=null;
        fuel=rangeMeters=odometer=null;
    }
}
